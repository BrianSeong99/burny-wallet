# Burny — Post-Project Feedback

Project: Burny Corporate Cards on Miden
Phases completed: Phase 1 (Contracts) + Phase 2 (Frontend)

## What Worked Well

### CLAUDE.md guidance
- The layered CLAUDE.md structure (global → project → frontend-template) provided clear, non-conflicting instructions at each scope. Never had to guess which rules applied.
- The "Which Directory to Work In" table in the project CLAUDE.md made it immediately clear where to work for each task type.
- The frontend CLAUDE.md's SDK hook reference and test mock patterns were directly usable — no guesswork on the correct API to use.

### Hooks (automated verification)
- The `frontend-typecheck.sh` PostToolUse hook caught type errors immediately after every file write/edit, before tests even ran. This tight feedback loop prevented error accumulation.
- The `frontend-tests.sh` hook running affected tests after edits was valuable — it confirmed each change in isolation rather than batching errors at the end.
- Having both hooks run silently (no output on success) kept the workflow clean.

### Test infrastructure
- The pre-built mock factory (`mocks/miden-sdk-react.ts`) and fixtures (`fixtures/accounts.ts`, `fixtures/notes.ts`) made writing tests fast. Mocking 20+ SDK hooks by hand would have been painful.
- The test pattern examples (`patterns/provider-setup.test.tsx`, `mutation-hook.test.tsx`) served as copy-paste templates that actually worked.
- The existing `useIncrementCounter` hook was an excellent reference implementation — every pattern needed for Burny (package loading, note construction, transaction submission, sync/refetch) was demonstrated there.

### Contract → Frontend handoff
- The `.masp` artifact pipeline (build in project-template → copy to public/packages → load at runtime) is clean and well-documented.
- Having the contract source code available for reference (storage slot names, note input layouts, method signatures) was essential for building correct frontend bindings.

## What Was Missing or Confusing

### SDK type declarations vs runtime API
- The Miden SDK's TypeScript declarations don't fully match the runtime WASM API. Methods like `FeltArray.push()`, `NoteAssets.push()`, `Felt.asInt()`, `AccountId.prefix()`/`suffix()` exist at runtime and in `.d.ts` files, but the initial implementation used wrong method names (`append`, `addAsset`, `toBigInt`, `toFelts`) because the plan spec used those names. Had to manually grep the SDK `.d.ts` files to find the correct API.
- **Suggestion**: Add a "Miden SDK API quick reference" to the frontend CLAUDE.md or as a skill, covering the most common class methods with correct signatures.

### Constructor mock pattern for vitest
- Vitest v4 requires `function` keyword (not arrow functions) for mocks that are called with `new`. This caused all `useBurnyAction` tests to fail on first run. The error message ("vi.fn() mock did not use 'function' or 'class'") is clear but this is a common gotcha.
- **Suggestion**: Add a note to the testing-patterns skill: "When mocking SDK classes called with `new`, always use `vi.fn(function() { ... })` not `vi.fn(() => { ... })`."

### NETWORK_SYNC_DELAY_MS in tests
- The 10-second sync delay in `useBurnyAction` caused test timeouts. Had to mock the config module to override the delay to 0ms.
- **Suggestion**: Document this pattern in testing-patterns: "For hooks with network delays, mock `@/config` to set `NETWORK_SYNC_DELAY_MS: 0`."

### No deploy script or live verification
- Phase 2 frontend is complete but untested against a real testnet deployment. The deploy script (`deploy_burny.rs`) was deferred. Without it, the frontend can't be verified end-to-end with real wallet interactions.
- This is expected for the template — just noting the gap.

## Suggested Improvements

### New skills to create

1. **`miden-sdk-api`** — Quick reference for the most-used SDK classes with correct TypeScript method names. Covers: `Felt`, `Word`, `FeltArray`, `NoteAssets`, `AccountId`, `NoteTag`, `NoteInputs`, `NoteMetadata`, `FungibleAsset`. Would have saved 15+ minutes of `.d.ts` spelunking.

2. **`note-construction`** — Step-by-step pattern for building and submitting custom notes from the frontend. Covers: loading .masp packages, building inputs, constructing metadata/recipient/assets, submitting via wallet adapter. The `useIncrementCounter` example covers the simple case but multi-input notes (like spend-note with 9 inputs) need their own reference.

### Hook improvements

- Consider a hook that validates `.masp` artifact freshness — compare contract source timestamps against artifact timestamps to catch stale packages.

### Documentation improvements

- The `Word.toU64s()` method returns `bigint[]` but this isn't documented anywhere in CLAUDE.md or skills. It's the primary way to read Value storage slots. Should be in the SDK API reference.
- The storage slot naming convention (`miden::component::miden_<package_name>::<slot_name>`) is documented only by example. An explicit rule would help.

## Patterns Worth Capturing

### Storage slot reading pattern
```ts
const word = account.storage().getItem(SLOT_NAME);
const felts = word.toU64s(); // returns bigint[4]
```
This is the standard way to read Value slots. Should be in the SDK patterns skill.

### Multi-operation hook pattern
For contracts with many operations (like Burny's 9 note types), a single `useAction` hook that returns all operations is cleaner than 9 separate hooks. Each operation is a `useCallback` that loads the specific .masp package, builds the note with correct inputs, and submits via a shared `submitNote` helper.

### Confirmation UX for destructive operations
The `AdminPanel` uses a two-click pattern (click → confirm/cancel) for sweep and revoke. This is a reusable pattern for any destructive blockchain operation.

### Budget validation in spend forms
Client-side validation against per-tx, daily, and total limits before submission prevents wasted gas on transactions that will fail on-chain. The `EmployeePanel` pattern of computing `validationError` from config + remaining budgets is reusable.
