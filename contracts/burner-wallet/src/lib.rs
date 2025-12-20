//! Burner Wallet Component
//!
//! A wallet component with embedded spending policies that are enforced at the ZK-proof level.
//! The admin creates this account with spending limits, and the user can spend within those limits.
//!
//! ## How It Works
//!
//! 1. Admin creates account and calls `init_policy()` with spending limits
//! 2. Admin funds the account by sending assets (calls `receive_asset()`)
//! 3. Admin shares access with user (encrypted seed)
//! 4. User calls `send_asset()` - policy is enforced at ZK-proof level
//! 5. If limits exceeded, the proof generation FAILS - transaction cannot exist
//!
//! ## Storage Layout
//! - Slot 0: admin_account_id - The admin's AccountId for override operations
//! - Slot 1: policy_config - [max_per_tx, daily_max, total_cap, expiry_block]
//! - Slot 2: spending_state - [daily_spent, total_spent, last_reset_block, revoked]

#![no_std]
#![feature(alloc_error_handler)]

use miden::{
    component, felt, native_account, output_note, tx, Asset, Felt, NoteIdx, Value, ValueAccess,
    Word,
};

/// Blocks per day approximation (~3 seconds per block)
const BLOCKS_PER_DAY: u64 = 28800;

/// Burner wallet with spending policy enforcement.
///
/// This component extends the basic wallet with spending limits that are
/// cryptographically enforced - violations make proof generation impossible.
#[component]
struct BurnerWallet {
    /// Admin's account ID for privileged operations
    #[storage(slot(0), description = "admin account id")]
    admin_account_id: Value,

    /// Policy configuration: [max_per_tx, daily_max, total_cap, expiry_block]
    #[storage(slot(1), description = "policy configuration")]
    policy_config: Value,

    /// Current spending state: [daily_spent, total_spent, last_reset_block, revoked]
    #[storage(slot(2), description = "spending state")]
    spending_state: Value,
}

#[component]
impl BurnerWallet {
    // ========== STANDARD WALLET OPERATIONS ==========

    /// Receive assets into the burner wallet vault.
    /// Anyone can send assets to this wallet (no restrictions on receiving).
    pub fn receive_asset(&mut self, asset: Asset) {
        native_account::add_asset(asset);
    }

    /// Send asset with policy enforcement.
    ///
    /// This is the core function that enforces spending limits.
    /// All policy checks are performed BEFORE the transfer - if any fail,
    /// the ZK proof generation will fail and the transaction cannot exist.
    ///
    /// ## Policy Checks (all must pass)
    /// 1. Wallet is not revoked
    /// 2. Wallet has not expired (if expiry is set)
    /// 3. Amount <= max_per_tx
    /// 4. daily_spent + amount <= daily_max (resets every ~28800 blocks / ~24 hours)
    /// 5. total_spent + amount <= total_cap (lifetime limit)
    pub fn send_asset(&mut self, asset: Asset, note_idx: NoteIdx) {
        // Read current spending state from storage
        let state: Word = self.spending_state.read();
        let daily_spent = state[0];
        let total_spent = state[1];
        let last_reset_block = state[2];
        let revoked = state[3];

        // ===== CHECK 1: Wallet is not revoked =====
        // If revoked != 0, proof generation fails
        assert!(revoked == felt!(0));

        // Read policy configuration from storage
        let policy: Word = self.policy_config.read();
        let max_per_tx = policy[0];
        let daily_max = policy[1];
        let total_cap = policy[2];
        let expiry_block = policy[3];

        // Get current block number from transaction context
        let current_block = tx::get_block_number();

        // ===== CHECK 2: Wallet has not expired =====
        // If expired, proof generation fails
        if expiry_block != felt!(0) {
            assert!(current_block.as_u64() < expiry_block.as_u64());
        }

        // Extract amount from fungible asset (first element contains the amount)
        let amount = asset.inner[0];

        // ===== CHECK 3: Per-transaction limit =====
        // If exceeds max_per_tx, proof generation fails
        assert!(amount.as_u64() <= max_per_tx.as_u64());

        // Calculate if daily counter should reset (~24 hours have passed)
        let current_block_u64 = current_block.as_u64();
        let last_reset_u64 = last_reset_block.as_u64();
        let blocks_since_reset = current_block_u64.saturating_sub(last_reset_u64);
        let daily_reset_needed = blocks_since_reset >= BLOCKS_PER_DAY;

        let current_daily_spent = if daily_reset_needed {
            0u64
        } else {
            daily_spent.as_u64()
        };

        // ===== CHECK 4: Daily limit =====
        // If exceeds daily_max, proof generation fails
        let amount_u64 = amount.as_u64();
        let new_daily_spent = current_daily_spent + amount_u64;
        assert!(new_daily_spent <= daily_max.as_u64());

        // ===== CHECK 5: Total lifetime cap =====
        // If exceeds total_cap, proof generation fails
        let new_total_spent = total_spent.as_u64() + amount_u64;
        assert!(new_total_spent <= total_cap.as_u64());

        // All checks passed! Update spending state
        let new_last_reset = if daily_reset_needed {
            current_block
        } else {
            last_reset_block
        };

        let new_state = Word::from([
            Felt::from_u64_unchecked(new_daily_spent),
            Felt::from_u64_unchecked(new_total_spent),
            new_last_reset,
            felt!(0), // not revoked
        ]);
        self.spending_state.write(new_state);

        // Execute the transfer:
        // 1. Remove asset from this account's vault
        // 2. Add asset to the output note (which will be sent to recipient)
        let removed_asset = native_account::remove_asset(asset);
        output_note::add_asset(removed_asset, note_idx);
    }

    // ========== QUERY FUNCTIONS ==========

    /// Get current policy configuration.
    /// Returns: [max_per_tx, daily_max, total_cap, expiry_block]
    pub fn get_policy(&self) -> Word {
        self.policy_config.read()
    }

    /// Get current spending state.
    /// Returns: [daily_spent, total_spent, last_reset_block, revoked]
    pub fn get_spending_state(&self) -> Word {
        self.spending_state.read()
    }

    /// Get remaining spending limits (useful for UI display).
    /// Returns: [max_per_tx, remaining_daily, remaining_total, blocks_until_expiry]
    pub fn get_remaining_limits(&self) -> Word {
        let policy: Word = self.policy_config.read();
        let state: Word = self.spending_state.read();

        let current_block = tx::get_block_number();
        let current_block_u64 = current_block.as_u64();
        let last_reset_u64 = state[2].as_u64();
        let blocks_since_reset = current_block_u64.saturating_sub(last_reset_u64);

        // Check if daily counter should reset
        let daily_spent = if blocks_since_reset >= BLOCKS_PER_DAY {
            0u64
        } else {
            state[0].as_u64()
        };

        // Calculate remaining limits
        let remaining_daily = policy[1].as_u64().saturating_sub(daily_spent);
        let remaining_total = policy[2].as_u64().saturating_sub(state[1].as_u64());

        // Calculate blocks until expiry (0 if no expiry or already expired)
        let expiry_u64 = policy[3].as_u64();
        let blocks_until_expiry = if expiry_u64 == 0 {
            0u64 // No expiry set
        } else if current_block_u64 >= expiry_u64 {
            0u64 // Already expired
        } else {
            expiry_u64 - current_block_u64
        };

        Word::from([
            policy[0], // max_per_tx is always the same
            Felt::from_u64_unchecked(remaining_daily),
            Felt::from_u64_unchecked(remaining_total),
            Felt::from_u64_unchecked(blocks_until_expiry),
        ])
    }
}
