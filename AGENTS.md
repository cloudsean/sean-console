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

## Design system

`docs/design.md` is the source of truth for colour, type, spacing, radii and component
anatomy; `skills/design-system/SKILL.md` is the rule for applying it. Load that skill
before building or restyling any UI here.

- Every colour, radius, font and spacing value comes from the tokens in
  `src/styles.css` (`:root`). A raw `#hex`, `rgb()`, pixel radius or font stack outside
  that block is a bug, and `scripts/check_design.py` fails the build on it.
- Interactive primitives need hover, focus-visible and disabled states. A component with
  only a default state is incomplete.
- Status is never conveyed by colour alone: the pill carries a word.
- `{colors.accent}` is for inline links only; primary actions use `{colors.primary}`.
- Where the spec is silent, ask rather than invent. The one place it is silent today is a
  warning colour: `--warn` maps to `{colors.on-surface-muted}` until someone decides.
- The three families the spec names (Manrope, Inter, Source Code Pro) are self-hosted:
  `src/fonts.css` declares them from `public/fonts/*.woff2`, and the token block names
  them with a system fallback behind. A font CDN is refused by `scripts/check_design.py`,
  and so is an `@font-face` whose file is missing. Vendored typefaces keep their
  `OFL.txt`.

## Working rules

- Contract-first: land the contract change before the consumer.
- Use fake adapters in tests. Never claim a real integration without evidence
  (command output, log excerpt or test name).
- Keep the diff inside this component's boundary.
- Report changed files, test evidence, assumptions and blockers in every PR.
