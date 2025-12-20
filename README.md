# Burny - Miden Burner Wallet

A burner wallet system for Miden where admins create accounts with embedded spending policies. Policy enforcement happens at the ZK-proof level, making violations cryptographically impossible.

## Overview

**Burny** enables:

- Admin creates a burner account with spending limits (max per tx, daily max, total cap)
- Admin funds the account and shares encrypted access with a user
- User can spend within policy limits - enforcement happens at ZK-proof level
- If limits are exceeded, proof generation fails - the transaction cannot exist
- Admin retains override capabilities (revoke, sweep funds, update policy)

## Project Structure

```
Burny/
├── Cargo.toml                    # Workspace root
├── rust-toolchain.toml
├── contracts/
│   ├── burner-wallet/            # Main wallet component with policy enforcement
│   │   ├── Cargo.toml
│   │   └── src/lib.rs
│   └── burner-auth/              # Authentication component (Falcon512)
│       ├── Cargo.toml
│       └── src/lib.rs
├── integration/                  # Integration tests and scripts
└── frontend/                     # React frontend (via create-miden-app)
```

## Contracts

### burner-wallet

The main wallet component with spending policy enforcement.

**Storage Layout:**

| Slot | Field | Description |
|------|-------|-------------|
| 0 | `admin_account_id` | Admin's AccountId for privileged operations |
| 1 | `policy_config` | `[max_per_tx, daily_max, total_cap, expiry_block]` |
| 2 | `spending_state` | `[daily_spent, total_spent, last_reset_block, revoked]` |

**User Functions:**

- `receive_asset(asset)` - Receive assets into the wallet vault
- `send_asset(asset, note_idx)` - Send assets with policy enforcement
- `get_policy()` - Get current policy configuration
- `get_spending_state()` - Get current spending state
- `get_remaining_limits()` - Get remaining spending capacity

**Admin Functions:**

- `init_policy(admin_id, policy)` - Initialize wallet with policy
- `admin_revoke()` - Revoke wallet (blocks all sends)
- `admin_unrevoke()` - Restore wallet access
- `admin_sweep(asset, note_idx)` - Sweep funds (bypasses all limits)
- `admin_update_policy(new_policy)` - Update policy configuration
- `admin_reset_daily()` - Reset daily spending counter

### burner-auth

Authentication component using RPO-Falcon512 signatures.

**Storage Layout:**

| Slot | Field | Description |
|------|-------|-------------|
| 0 | `user_public_key` | User's Falcon512 public key hash |

**Functions:**

- `auth_procedure(arg)` - Main auth (verifies transaction signature)
- `set_user_key(pub_key)` - Set user's public key
- `get_user_key()` - Get current public key

## Policy Enforcement

All checks happen before any state changes. If any check fails, ZK proof generation fails:

```
send_asset() execution:
│
├─ CHECK 1: revoked == 0 (wallet not revoked)
├─ CHECK 2: current_block < expiry_block (not expired)
├─ CHECK 3: amount <= max_per_tx (per-tx limit)
├─ CHECK 4: daily_spent + amount <= daily_max (daily limit, resets every ~24h)
├─ CHECK 5: total_spent + amount <= total_cap (lifetime cap)
│
├─ UPDATE: spending_state
└─ EXECUTE: remove_asset → add_to_note
```

## Installation

1. Install Rust: <https://rustup.rs/>
2. Install Miden toolchain:

   ```bash
   curl -sSf https://raw.githubusercontent.com/0xMiden/midenup/main/install.sh | bash
   midenup install
   ```

## Building

```bash
# Build all contracts
cd contracts/burner-wallet && miden build
cd contracts/burner-auth && miden build

# Or from workspace root
miden build --manifest-path contracts/burner-wallet/Cargo.toml
miden build --manifest-path contracts/burner-auth/Cargo.toml
```

Output: `target/miden/debug/*.masp` files

## Frontend

The frontend is a React + Vite app created with `create-miden-app`:

```bash
cd frontend
npm install
npm run dev
```

## User Flow

### Admin Flow

1. Create burner account with policy limits
2. Fund the account via P2ID note
3. Generate encrypted share link + password
4. Share link (QR/copy) and password separately with user

### User Flow

1. Scan QR or paste link
2. Enter password to decrypt seed
3. Import burner account to wallet
4. View balance and remaining limits
5. Send assets within policy limits

## Block Time Constants

```rust
// Approximate (assuming ~3 seconds per block)
const BLOCKS_PER_MINUTE: u64 = 20;
const BLOCKS_PER_HOUR: u64 = 1200;
const BLOCKS_PER_DAY: u64 = 28800;
```

## License

MIT
