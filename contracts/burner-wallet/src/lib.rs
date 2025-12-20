//! Burner Wallet Component
//!
//! A wallet component with embedded spending policies that are enforced at the ZK-proof level.
//! The admin creates this account with spending limits, and the user can spend within those limits.
//!
//! Storage Layout:
//! - Slot 0: admin_account_id - The admin's AccountId for override operations
//! - Slot 1: policy_config - [max_per_tx, daily_max, total_cap, expiry_block]
//! - Slot 2: spending_state - [daily_spent, total_spent, last_reset_block, revoked]

#![no_std]

use miden::{
    component, felt, native_account, output_note, tx, Asset, Felt, NoteIdx, Value, ValueAccess,
    Word,
};

/// Blocks per day approximation (~3 seconds per block)
const BLOCKS_PER_DAY: u64 = 28800;

/// Burner wallet with spending policy enforcement.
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
