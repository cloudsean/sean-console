# AGENTS.md — sean-console

## Purpose

User and admin UI for Sean Cloud: jobs, live logs, notebooks and compute accounts.

## Owned scope

The typed API client, SSE consumption, route permissions, and the components in `src/`.
The console renders state it does not own and never writes to another component's data.

## Forbidden responsibilities

- Do not implement functionality owned by another `sean-*` component.
- Do not store, log or commit credentials, tokens or provider secrets. The account form
  submits a credential *reference*; a raw token is refused by the control plane.
- Do not change shared contracts (`sean-spec`) from this repository.
- Do not deploy to production, rotate secrets, or merge failing checks without
  explicit authorization from the owner.
- Do not present seeded data as real: every fallback carries a `demo data` label.
- Do not render notebook output as HTML. Untrusted code produced it; the collector
  appends text nodes only.

## Contracts consumed

| Service | Endpoints |
|---|---|
| `sean-control` | `GET/POST /v1/jobs`, `GET/DELETE /v1/jobs/{id}`, `GET/POST /v1/admin/accounts`, `PATCH /v1/admin/accounts/{id}` |
| `sean-observability` | `GET /v1/jobs/{id}/logs`, `GET /v1/jobs/{id}/logs/stream`, `GET /v1/metrics` |
| `sean-notebook-gateway` | `POST /v1/notebooks/{id}/sessions`, `POST /v1/sessions/{id}/execute`, `POST /v1/sessions/{id}/interrupt`, `POST /v1/sessions/{id}/restart`, `GET /v1/sessions/{id}/events`, `DELETE /v1/sessions/{id}` |

The bodies are mirrored in `src/api/types.ts` and pinned by `tests/unit/client.test.ts`.
The control plane nests the submitted document, so the GPU request is
`job.spec.spec.resources.gpu`; do not flatten it.

## Build and test

```bash
npm install
npm run typecheck
npm test
npm run build
./scripts/smoke.sh
python3 scripts/check.py
```

`./scripts/e2e_console.sh` runs the real services end to end; it needs the sibling
checkouts and exits `0` with `SKIP` when they are missing. CI runs the checks in
`.github/workflows/ci.yml`.

## Working rules

- Contract-first: land the contract change before the consumer.
- Use fake adapters in tests. Never claim a real integration without evidence
  (command output, log excerpt or test name).
- Keep the diff inside this component's boundary.
- Report changed files, test evidence, assumptions and blockers in every PR.
