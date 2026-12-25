# Test plan — sean-console

Stack: React / TypeScript / Vite. Nothing is implemented yet, so every case below is a target,
not a passing test. This file states how sean-console will be proven correct and what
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

- Dataset upload/import/download.
- Admin account drain.
- Permissions.
- Accessibility.
- Large table virtualization.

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
