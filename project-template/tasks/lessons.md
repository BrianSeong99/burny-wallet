# Lessons Learned — Burny Wallet Project

## Miden Compiler Bugs

### 1. `build_fungible_asset()` WASM→MASM adapter bug
- `asset::build_fungible_asset()` fails with assertion error code 0
- **Workaround**: Manually construct Asset: `Asset::new(Word::from([amount, felt!(0), faucet_suffix, faucet_prefix]))`
- Layout: `[amount, 0, faucet_id_suffix, faucet_id_prefix]`

### 2. Compiler executes ALL if/else branches
- The Miden WASM→MASM compiler evaluates code in untaken branches, including side effects
- With 3+ branches: accessing array indices or creating output notes in untaken branches causes runtime errors
- **Workaround**: Split into separate note scripts with max 2 branches each
- Even with 2 branches, pad note inputs to cover the maximum input indices accessed by any branch

## MockChain Testing Pitfalls

### 3. Static serial numbers cause nullifier collisions
- `create_testing_note_from_package()` uses a static serial_num `[0, 0, 0, 0]` for all notes
- **Nullifier = hash(serial_num, script_hash, input_hash, asset_hash)** — sender is NOT included
- Two notes with same (script, inputs, assets) will have identical nullifiers regardless of sender
- **Symptoms**: Cryptic "assertion failed at clock cycle X with error code: 0" — NOT a "duplicate nullifier" error message
- **Fix**: Ensure unique inputs across notes with the same script. For spend notes, use an atomic counter for serial_num[0]. For admin notes, add unique padding values.

### 4. Unauthenticated notes need registration
- Notes created after `builder.build()` cannot be used as unauthenticated notes without inclusion proofs
- **Symptom**: "unauthenticated note... was not created in the same block and no inclusion proof was provided"
- **Fix**: Create all notes before `builder.build()`, add as `OutputNote::Full`, then consume as authenticated notes

### 5. NoteType values
- Public = 1 (0b01), Private = 2 (0b10), Encrypted = 3 (0b11)
- `output_note::create()` only provides a recipient digest — use **Private (2)** for P2ID notes
- Public notes require full NoteRecipient details which aren't available at creation time

## Architecture Decisions

### 6. Split note scripts for admin operations
Due to compiler bug #2, admin operations split into:
- `admin-note` — freeze(1) / unfreeze(2)
- `sweep-note` — sweep (standalone, no op_code)
- `adjust-note` — adjust_limits(4) / reset_daily(5)
- `access-note` — revoke(6) / assign(7)
Max 2 if/else branches per note script.
