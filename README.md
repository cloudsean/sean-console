# sean-notebook

Reusable notebook editor and cell rendering package.

- **Owner:** `@cloudsean/notebook-frontend` (team not yet provisioned; interim maintainer `@trlocne`)
- **Stack:** React / TypeScript / CodeMirror 6
- **Stage:** skeleton only. No behaviour is implemented in this repository yet.

## Responsibilities

ipynb document model; revision autosave; gateway execution events; sanitized rich output.

## Boundaries

This repository implements only the scope above. It must not:

- Hold provider credentials, tokens or plaintext secrets in source, config or logs;
- Write to tables owned by another component (single write owner per table);
- Bypass the versioned contracts published by `sean-spec`;
- Deploy production or merge failing checks without explicit authorization.

## Acceptance criteria

- Large notebook render.
- Cell reorder.
- Reconnect.
- Autosave conflict.
- Unsafe HTML blocked.

## Verification

`pnpm install --frozen-lockfile; pnpm lint; pnpm test; pnpm build` (commands become mandatory once corresponding tooling is configured).

Repository checks (CI parity): `python3 scripts/check.py`.

## Layout

```text
sean-notebook/
├── .github/
│   ├── CODEOWNERS
│   ├── pull_request_template.md
│   └── workflows/
│       ├── ci.yml
│       └── release.yml
├── .gitignore
├── AGENTS.md
├── CHANGELOG.md
├── CONTRIBUTING.md
├── README.md
├── SECURITY.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── CONTRACTS.md
│   └── TEST_PLAN.md
├── package.json
├── pnpm-lock.yaml
├── src/
│   ├── autosave
│   ├── cells
│   ├── editor
│   ├── files
│   ├── kernel
│   ├── markdown
│   ├── outputs
│   ├── state
│   ├── terminal
│   ├── variables
│   ├── virtualization
│   └── workers
├── tests/
│   ├── e2e
│   └── unit
└── tsconfig.json
```

Directories are committed as boundaries for the phases listed in `docs/ROADMAP.md`.
Files named in the tree above are created by the phase that implements them; they
are intentionally absent while this is a skeleton.

## Local setup

Nothing to run yet: this repository has no build or test target until the first
implementation phase lands a language manifest. When it does, the exact commands
are recorded here and in `AGENTS.md`.
