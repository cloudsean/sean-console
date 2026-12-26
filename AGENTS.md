# AGENTS.md — sean-console

## Purpose

User and admin UI, including dataset catalog and optimization center.

## Owned scope

Generated API client; route permissions; SSE telemetry; notebook editor integration.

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

No language manifest exists yet, so there is no build or test command. The first
implementation phase adds the manifest, the real commands below, and the matching
jobs to the workflow.

- Build: not available yet
- Test: not available yet
- Lint: not available yet

## Working rules

- Contract-first: land the contract change before the consumer.
- Use fake adapters in tests. Never claim a real integration without evidence
  (command output, log excerpt or test name).
- Keep the diff inside this component's boundary.
- Report changed files, test evidence, assumptions and blockers in every PR.

## Repository-specific instruction


