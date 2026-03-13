#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use alloc::vec;
use miden::{
    active_account, component, felt, native_account, output_note, tx, AccountId, Asset,
    Digest, Felt, NoteType, Recipient, Tag, Value, ValueAccess, Word,
};

// P2ID note script MAST root from miden-standards 0.13.3
const P2ID_SCRIPT_ROOT: [u64; 4] = [
    13362761878458161062,
    15090726097241769395,
    444910447169617901,
    3558201871398422326,
];

const SECONDS_PER_DAY: u64 = 86400;

#[component]
struct BurnyWallet {
    /// [per_tx_limit, daily_limit, total_limit, expiry_timestamp]
    #[storage(description = "spending policy configuration")]
    config: Value,

    /// [admin_prefix, admin_suffix, faucet_prefix, faucet_suffix]
    #[storage(description = "admin account ID and faucet ID")]
    admin: Value,

    /// [frozen, daily_spent, total_spent, last_reset_day]
    #[storage(description = "spending state tracking")]
    state: Value,

    /// [owner_prefix, owner_suffix, 0, 0]
    #[storage(description = "authorized spender identity")]
    owner: Value,
}

#[component]
impl BurnyWallet {
    // ── Initialization ───────────────────────────────────────────────

    /// Set initial policy, admin/faucet IDs, and owner. Called once at setup.
    pub fn initialize(&mut self, config: Word, admin: Word, owner: Word) {
        self.config.write(config);
        self.admin.write(admin);
        self.owner.write(owner);
        // state starts at zero (unfrozen, no spending)
        self.state.write(Word::from_u64_unchecked(0, 0, 0, 0));
    }

    // ── Asset receipt ────────────────────────────────────────────────

    /// Add asset to vault. No restrictions on funding.
    pub fn receive_asset(&mut self, asset: Asset) {
        self.add_asset(asset);
    }

    // ── Core spending ────────────────────────────────────────────────

    /// Policy-enforced spend: validates owner, limits, and creates P2ID output note.
    pub fn spend(
        &mut self,
        sender_prefix: Felt,
        sender_suffix: Felt,
        amount: Felt,
        recipient_prefix: Felt,
        recipient_suffix: Felt,
        serial_num: Word,
        tag: Felt,
        note_type: Felt,
    ) {
        // 1. Validate sender is the authorized owner
        require_owner(&self.owner, sender_prefix, sender_suffix);

        // 2. Check wallet is not frozen
        require_not_frozen(&self.state);

        // 3. Check wallet has not expired
        require_not_expired(&self.config);

        let config: Word = self.config.read();
        let amt = amount.as_u64();

        // 4. Per-transaction limit
        let per_tx_limit = config[0].as_u64();
        assert!(amt <= per_tx_limit, "exceeds per-tx limit");

        // 5–7. Daily and total limit tracking
        let mut state: Word = self.state.read();
        let timestamp = tx::get_block_timestamp();
        let current_day = timestamp.as_u64() / SECONDS_PER_DAY;
        let last_reset_day = state[3].as_u64();

        // Reset daily counter if new day
        let daily_spent = if current_day > last_reset_day {
            state[3] = Felt::from_u64_unchecked(current_day);
            0u64
        } else {
            state[1].as_u64()
        };

        let daily_limit = config[1].as_u64();
        assert!(daily_spent + amt <= daily_limit, "exceeds daily limit");

        let total_spent = state[2].as_u64();
        let total_limit = config[2].as_u64();
        assert!(total_spent + amt <= total_limit, "exceeds total limit");

        // 8. Update state
        state[1] = Felt::from_u64_unchecked(daily_spent + amt);
        state[2] = Felt::from_u64_unchecked(total_spent + amt);
        self.state.write(state);

        // 9–11. Build asset, remove from vault, create P2ID output note
        let admin: Word = self.admin.read();
        let asset = build_fungible_asset_manual(amount, admin[2], admin[3]);
        native_account::remove_asset(asset);

        let recipient_id = AccountId::new(recipient_prefix, recipient_suffix);
        create_p2id_note(serial_num, asset, recipient_id, tag, note_type);
    }

    // ── Read-only queries ────────────────────────────────────────────

    /// Read spending policy configuration.
    pub fn get_config(&self) -> Word {
        self.config.read()
    }

    /// Read spending state (with lazy daily reset for display).
    pub fn get_state(&self) -> Word {
        self.state.read()
    }

    /// Read admin and faucet IDs.
    pub fn get_admin(&self) -> Word {
        self.admin.read()
    }

    /// Read authorized spender (owner) identity.
    pub fn get_owner(&self) -> Word {
        self.owner.read()
    }

    // ── Admin operations ─────────────────────────────────────────────

    /// Freeze the wallet — spending is blocked until unfrozen.
    pub fn freeze(&mut self, sender_prefix: Felt, sender_suffix: Felt) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        let mut state: Word = self.state.read();
        state[0] = felt!(1);
        self.state.write(state);
    }

    /// Unfreeze the wallet — re-enable spending.
    pub fn unfreeze(&mut self, sender_prefix: Felt, sender_suffix: Felt) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        let mut state: Word = self.state.read();
        state[0] = felt!(0);
        self.state.write(state);
    }

    /// Sweep all assets back to admin via P2ID output note.
    pub fn sweep(
        &mut self,
        sender_prefix: Felt,
        sender_suffix: Felt,
        serial_num: Word,
        tag: Felt,
        note_type: Felt,
    ) {
        require_admin(&self.admin, sender_prefix, sender_suffix);

        let admin: Word = self.admin.read();
        let admin_id = AccountId::new(
            Felt::from_u64_unchecked(admin[0].as_u64()),
            Felt::from_u64_unchecked(admin[1].as_u64()),
        );

        // Build asset from faucet and remove entire vault balance
        // We use get_balance to determine how much is in the vault
        let faucet_id = AccountId::new(
            Felt::from_u64_unchecked(admin[2].as_u64()),
            Felt::from_u64_unchecked(admin[3].as_u64()),
        );

        // Get the vault balance for this faucet
        let balance = active_account::get_balance(faucet_id);
        if balance.as_u64() > 0 {
            let asset = build_fungible_asset_manual(balance, admin[2], admin[3]);
            native_account::remove_asset(asset);
            create_p2id_note(serial_num, asset, admin_id, tag, note_type);
        }
    }

    /// Adjust spending limits (per-tx, daily, total). Preserves expiry.
    pub fn adjust_limits(
        &mut self,
        sender_prefix: Felt,
        sender_suffix: Felt,
        per_tx: Felt,
        daily: Felt,
        total: Felt,
    ) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        let mut config: Word = self.config.read();
        config[0] = per_tx;
        config[1] = daily;
        config[2] = total;
        self.config.write(config);
    }

    /// Reset daily spending counter to zero.
    pub fn reset_daily(&mut self, sender_prefix: Felt, sender_suffix: Felt) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        let mut state: Word = self.state.read();
        state[1] = felt!(0);
        self.state.write(state);
    }

    /// Revoke access — clear owner so no one can spend.
    pub fn revoke(&mut self, sender_prefix: Felt, sender_suffix: Felt) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        self.owner.write(Word::from_u64_unchecked(0, 0, 0, 0));
    }

    /// Assign a new owner (spender). Used for initial assignment and reassignment.
    pub fn assign(
        &mut self,
        sender_prefix: Felt,
        sender_suffix: Felt,
        new_owner_prefix: Felt,
        new_owner_suffix: Felt,
    ) {
        require_admin(&self.admin, sender_prefix, sender_suffix);
        self.owner
            .write(Word::from([new_owner_prefix, new_owner_suffix, felt!(0), felt!(0)]));
    }
}

// ── Private helpers ──────────────────────────────────────────────────

fn require_owner(owner_slot: &Value, sender_prefix: Felt, sender_suffix: Felt) {
    let owner: Word = owner_slot.read();
    assert!(
        owner[0] == sender_prefix && owner[1] == sender_suffix,
        "sender is not the owner"
    );
}

fn require_admin(admin_slot: &Value, sender_prefix: Felt, sender_suffix: Felt) {
    let admin: Word = admin_slot.read();
    assert!(
        admin[0] == sender_prefix && admin[1] == sender_suffix,
        "sender is not the admin"
    );
}

fn require_not_frozen(state_slot: &Value) {
    let state: Word = state_slot.read();
    assert!(state[0].as_u64() == 0, "wallet is frozen");
}

fn require_not_expired(config_slot: &Value) {
    let config: Word = config_slot.read();
    let expiry = config[3].as_u64();
    // expiry of 0 means no expiry
    if expiry > 0 {
        let timestamp = tx::get_block_timestamp();
        assert!(timestamp.as_u64() < expiry, "wallet has expired");
    }
}

/// Manually construct a fungible asset, bypassing build_fungible_asset which has
/// a WASM→MASM adapter bug. Layout: [amount, 0, faucet_suffix, faucet_prefix]
fn build_fungible_asset_manual(amount: Felt, faucet_prefix: Felt, faucet_suffix: Felt) -> Asset {
    Asset::new(Word::from([amount, felt!(0), faucet_suffix, faucet_prefix]))
}

fn create_p2id_note(
    serial_num: Word,
    asset: Asset,
    recipient_id: AccountId,
    tag: Felt,
    note_type: Felt,
) {
    let script_root = Digest::from_word(Word::from([
        Felt::from_u64_unchecked(P2ID_SCRIPT_ROOT[0]),
        Felt::from_u64_unchecked(P2ID_SCRIPT_ROOT[1]),
        Felt::from_u64_unchecked(P2ID_SCRIPT_ROOT[2]),
        Felt::from_u64_unchecked(P2ID_SCRIPT_ROOT[3]),
    ]));

    // P2ID note inputs: [target_suffix, target_prefix]
    let inputs = vec![recipient_id.suffix, recipient_id.prefix];
    let recipient = Recipient::compute(serial_num, script_root, inputs);

    let note_idx = output_note::create(Tag::from(tag), NoteType::from(note_type), recipient);
    output_note::add_asset(asset, note_idx);
}
