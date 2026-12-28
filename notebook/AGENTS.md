# AGENTS.md — sean-notebook

## Purpose

Reusable notebook editor and cell rendering package.

## Owned scope

ipynb document model; revision autosave; gateway execution events; sanitized rich output.

## Forbidden responsibilities

- Do not implement functionality owned by another `sean-*` component.
- Do not store, log or commit credentials, tokens or provider secrets.
- Do not change shared contracts (`sean-spec`) from this repository.
- Do not deploy to production, rotate secrets, or merge failing checks without
  explicit authorization from the owner.

## Contracts consumed

All cross-component communication goes through versioned contracts in
`contracts/` (published by `sean-spec`). Pin the contract version you build
against; never redefine a shared message locally.

## Build and test

```bash
python3 scripts/check.py
```

Required files, line endings, trailing whitespace, credential-shaped strings and
relative documentation links. CI runs exactly this, from `.github/workflows/ci.yml`.

The package is TypeScript published as source: Node 22.18 strips the types, so there
is no build step and no runtime dependency. Both jobs run in CI
(`.github/workflows/ci.yml`) next to `scripts/check.py`.

- Install: `npm ci`
- Build: none; `npm run typecheck` (`tsc --noEmit`, `src` only) is the equivalent gate
- Test: `npm test` (`node --test 'tests/unit/*.test.ts'`)
- Lint: conventions are enforced by `tsc --noEmit` under `strict` and by `scripts/check.py`

## Working rules

- Contract-first: land the contract change before the consumer.
- Use fake adapters in tests. Never claim a real integration without evidence
  (command output, log excerpt or test name).
- Keep the diff inside this component's boundary.
- Report changed files, test evidence, assumptions and blockers in every PR.

## Repository-specific instruction


