# Burny Wallet — Post-Project Feedback

## What Worked Well

### Plan Mode
- The detailed plan (`bright-humming-pinwheel.md`) was invaluable across multiple sessions. It survived context compaction and session restarts, providing continuity for a complex multi-contract project.
- Storage layout, method signatures, and note input formats were all specified upfront — this prevented rework during implementation.

### Skills and CLAUDE.md Guidance
- `rust-sdk-patterns` and `rust-sdk-testing-patterns` skills gave the right starting patterns for account components and MockChain tests.
- `rust-sdk-pitfalls` correctly warned about Felt arithmetic traps (modular subtraction, field-order comparisons). Every comparison in the wallet uses `.as_u64()` as a result.
- The project-level CLAUDE.md build/test commands were accurate and saved time.

### Subagents
- Subagents were effective for parallel contract creation (adjust-note, access-note, sweep-note built simultaneously).
- Exploration subagents helped find `create_testing_note_from_package` internals (static serial number discovery).

### Task Tracking
- Task list kept progress visible across session restarts.

## What Was Missing or Incorrect

### Critical: No Documentation of Compiler Bugs
The two most time-consuming issues were undocumented Miden compiler bugs:
1. **`build_fungible_asset()` WASM→MASM adapter failure** — No skill or CLAUDE.md mentioned this. Cost ~2 hours of debugging before discovering manual Asset construction as a workaround.
2. **Compiler executes untaken if/else branches** — This is a fundamental limitation that forced an architectural change (splitting admin-note into 4 separate note scripts). No documentation anywhere. Cost ~3 hours.

These should be added to `rust-sdk-pitfalls` immediately.

### Critical: MockChain Static Serial Numbers
`create_testing_note_from_package()` uses `[0u64; 4]` as the serial number for ALL notes. This causes silent nullifier collisions when two notes share the same (script, inputs, assets) — even if they have different senders. The symptom is a cryptic "assertion failed at clock cycle X with error code: 0", not a "duplicate nullifier" error.

This should be documented in `rust-sdk-testing-patterns` with a clear warning and workaround pattern.

### Missing: NoteType Values
No skill documents the NoteType enum values (Public=1, Private=2, Encrypted=3) or that `output_note::create()` requires Private notes when you only have a recipient digest. This is a common pattern for P2ID notes and should be in `rust-sdk-patterns`.

### Build Hook Issues
The `build-contracts.sh` hook fired on every `Edit` to contract files and consistently blocked with "No stderr output". This interrupted the editing flow repeatedly (~15+ times). The hook should either:
- Handle the case where cargo-miden isn't in PATH gracefully
- Have a timeout that doesn't block the agent
- Only trigger on save, not on every edit

## Suggested Improvements

### New Skill: `miden-compiler-workarounds`
A dedicated skill documenting known compiler bugs and their workarounds:
- `build_fungible_asset()` → manual Asset construction with layout `[amount, 0, suffix, prefix]`
- If/else branch evaluation → max 2 branches per note script, pad inputs
- Any future bugs discovered

### Update `rust-sdk-pitfalls`
Add sections for:
- Fungible asset manual construction pattern
- Note script branch count limitation
- NoteType selection for output notes
- MockChain serial number uniqueness requirement

### Update `rust-sdk-testing-patterns`
Add:
- Warning about static serial numbers in `create_testing_note_from_package`
- Pattern for unique note creation (atomic nonce in serial_num or unique input padding)
- Warning about unauthenticated notes requiring pre-registration with builder
- Example of `prove_next_block_at()` for timestamp-dependent tests

### New Pattern: Multi-Contract Application
The Burny project pattern (1 account component + N note scripts with cross-component dependencies) is common enough to warrant a dedicated skill or section:
- Cargo.toml dependency setup (`[package.metadata.miden.dependencies]`)
- WIT interface generation and binding imports
- Testing pattern for consuming notes from different packages against one account

## Patterns to Capture as Skills

### 1. Policy-Enforced Account Pattern
```
Account component with:
- Config storage (limits, rules)
- Admin storage (authorized controller)
- State storage (tracking counters)
- Owner storage (authorized user)
- require_admin/require_owner guard functions
- Admin operations via dedicated note scripts
```

### 2. Note Script Splitting Pattern
When a note script needs 3+ branches, split into separate note scripts with max 2 branches each. Group related operations (freeze/unfreeze, revoke/assign) to minimize the number of scripts while staying under the branch limit.

### 3. Unique Note Creation Pattern
```rust
static NONCE: AtomicU64 = AtomicU64::new(1);
fn make_unique_note(pkg, sender, mut inputs, min_len) {
    let nonce = NONCE.fetch_add(1, Ordering::Relaxed);
    inputs.insert(unique_index, Felt::new(nonce)); // or pad with unique value
    // ...
}
```
