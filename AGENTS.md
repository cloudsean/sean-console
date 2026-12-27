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

The console is a Cloudscape console. `docs/design.md` maps every need to the
`@cloudscape-design/components` component that serves it and names what the console still
owns; `skills/design-system/SKILL.md` is the rule for applying it. Read both before
building or restyling any UI here.

- Compose pages from Cloudscape: `AppLayout`, `ContentLayout`, `Container`, `Header`,
  `ColumnLayout`, `Table`, `Form`, `FormField`, `Input`, `Select`, `Checkbox`, `Button`,
  `StatusIndicator`, `Alert`, `Flashbar`, `Tabs`, `CopyToClipboard`, `BarChart`, `Box`.
  A hand-rolled widget is a bug the design check reports.
- The visual refresh stylesheet is imported once, in `src/main.tsx`. Never restyle a
  `.awsui-*` class: a visual refresh must be a dependency bump, not a migration.
- `src/styles.css` owns one token block (`:root`): the self-hosted families, the spacing
  scale, and the code block's surfaces. A raw `#hex`, `rgb()`, pixel radius or font stack
  outside that block is a bug, and `scripts/check_design.py` fails the build on it.
- `lucide-react`, `recharts`, `motion` and a bundled editor theme are refused: Cloudscape
  supplies the icons, the chart, the motion and the light surface. The one exception is
  CodeMirror in `src/components/CellEditor.tsx`, which Cloudscape has no component for.
- Anything that displays data has four states: `loading`, `empty`, `Alert type="error"`,
  and ready. A table with only the ready state is incomplete.
- Status is never conveyed by colour alone: the `StatusIndicator` carries a word.
- Where the spec is silent, ask rather than invent — and say so in the pull request rather
  than reaching past a component's API.
- Inter and Source Code Pro are self-hosted: `src/fonts.css` declares them from
  `public/fonts/*.woff2`, and the token block names them with a system fallback behind. A
  font CDN is refused by `scripts/check_design.py`, and so is an `@font-face` whose file
  is missing. Vendored typefaces keep their `OFL.txt`.

## Working rules

- Contract-first: land the contract change before the consumer.
- Use fake adapters in tests. Never claim a real integration without evidence
  (command output, log excerpt or test name).
- Keep the diff inside this component's boundary.
- Report changed files, test evidence, assumptions and blockers in every PR.
