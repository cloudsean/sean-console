# Test plan — sean-notebook

Stack: React / TypeScript / CodeMirror 6. Nothing is implemented yet, so every case below is a target,
not a passing test. This file states how sean-notebook will be proven correct and what
it must never do in a test.

## Test levels

| Level | Runs in CI | Uses real provider | Purpose |
|---|---|---|---|
| Unit | yes | no | Pure logic, fakes for every adapter |
| Contract | yes | no | Message compatibility against `sean-spec` |
| Integration | yes, with a fake provider | no | Component wired to its collaborators |
| End-to-end | opt-in, budget-limited | yes | Real environment, recorded output |

## Rules

- Fakes for providers, storage and telemetry. A unit test never opens a network
  connection.
- Real provider or GPU runs are opt-in, tagged, budget-capped and never run on a
  pull request from an untrusted fork.
- No test asserts on credentials, and no fixture contains a token, even a fake
  one that looks real.
- A test that cannot fail is removed, not kept for coverage.
- Timing assertions have generous bounds; assert on ordering and state, not on
  wall-clock milliseconds.

## Acceptance criteria for this component

- Large notebook render.
- Cell reorder.
- Reconnect.
- Autosave conflict.
- Unsafe HTML blocked.

## What is checked today

```bash
python3 scripts/check.py
```

Required files, line endings, trailing whitespace, credential-shaped strings and
relative documentation links. Language-level tests arrive with the first
implementation phase and extend `.github/workflows/ci.yml`.

## Exit criteria for the implementation phase

- Every acceptance criterion above maps to a named test.
- Contract tests pin the `sean-spec` version this component consumes.
- The integration test uses a fake provider and asserts on the recorded calls.
- Any real-environment test is documented with the command that runs it and the
  budget it may consume.

## What is checked today

```bash
npm ci
npm run typecheck
npm test
python3 scripts/check.py
```

| Case | Test | Level |
|---|---|---|
| Large notebook render | `renders one window of a large notebook` | unit |
| Window clamping | `clamps a window that starts past the end or asks for nothing` | unit |
| Cell reorder | `moves a cell and keeps every id`, `moves a run of cells and keeps their order` | unit |
| Reorder refuses an impossible move | `refuses a move the document cannot satisfy` | unit |
| Reconnect | `a replay after a reconnect adds every output once` | unit |
| Autosave conflict | `surfaces a conflict and rebases the next save onto the server revision` | unit |
| Autosave coalescing | `coalesces edits that arrive while a save is running` | unit |
| Unsafe HTML blocked | `drops a script and the code inside it`, `drops an iframe with its content`, `refuses a javascript url and keeps a plain link` | unit |
| ipynb round trip | `round trips sources, outputs and cell order` | contract |

No test opens a socket, and no fixture contains a credential. The sanitizer cases are
the ones that must never regress: they render kernel output inside the console.
