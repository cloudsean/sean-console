# sean-console

User and admin UI for Sean Cloud: jobs, live logs, notebooks, and compute accounts.

- **Owner:** `@cloudsean/notebook-frontend`
- **Stack:** React 18 / TypeScript / Vite, [Cloudscape Design System](https://cloudscape.design)
  for every component, icon and chart, CodeMirror 6 for the notebook editor
- **Status:** working console against the real control plane, telemetry gateway and
  notebook gateway. No mock service is compiled into the bundle.

## What it does

| Page | Reads | Shows |
|---|---|---|
| Overview | `GET /v1/jobs`, `GET /v1/metrics`, log SSE | Job states, reconcile lag, live log lines, metric series |
| Training | `GET /v1/jobs`, log SSE per job | State, GPU request, attempt, fencing epoch, generation vs observed |
| Notebooks | `POST /v1/notebooks/{id}/sessions`, `/execute`, `/interrupt`, `/restart`, `DELETE /v1/sessions/{id}`, event SSE, `POST /v1/notebooks/{id}/training` | A multi-cell editor with a live kernel: run one cell or all, interrupt, restart, close; the document is stored on the control plane as `.ipynb` with revision-checked saves and a browser copy as the offline fallback; **train** turns it into a detached job |
| Serving | `GET/POST /v1/serve`, `GET/DELETE /v1/serve/{id}`, `GET /v1/serve/{id}/url`, `GET /v1/serve/{id}/logs`, `PUT/GET/DELETE /v1/aliases/{name}` | Start a Hugging Face model or an alias behind a tunnel, choose runtime, quantization, GPU and lease, watch it load in the model log or the sidecar log, take the URL again instead of paying for a second GPU, stop it |
| Accounts | `GET/POST /v1/admin/accounts`, `PATCH /v1/admin/accounts/{id}` | Register Modal workspaces, drain/disable/enable, allow-lists, budgets |

Every read is a real endpoint: the console owns no data of its own. When a service
does not answer, the page renders seeded data **and says so** with a `demo data`
pill naming the source; nothing is silently invented.

## Local setup

```bash
npm install
npm run dev        # http://localhost:5173, proxying the three services
```

The dev server proxies, so the browser never needs a CORS exception and the tenant
token stays in one place:

| Path | Default target | Override |
|---|---|---|
| `/api` | `http://127.0.0.1:8080` (sean-control) | `SEAN_CONTROL_URL` |
| `/telemetry` | `http://127.0.0.1:8087` (sean-observability) | `SEAN_TELEMETRY_URL` |
| `/notebook` | `http://127.0.0.1:8088` (sean-notebook-gateway) | `SEAN_NOTEBOOK_URL` |

Build-time configuration (Vite inlines these, so they are per-build):

| Variable | Meaning |
|---|---|
| `VITE_SEAN_TENANT` | Sent as `X-Sean-Tenant` on every request |
| `VITE_SEAN_OWNER` | Sent as `X-Sean-Owner` when a notebook session is created |
| `VITE_SEAN_TOKEN` | Sent as `Authorization: Bearer …` when set |
| `VITE_SEAN_CONTROL_BASE` / `_TELEMETRY_BASE` / `_NOTEBOOK_BASE` | Override the path prefixes |

A job's output is read from the control plane (`/api/v1/jobs/{id}/logs?follow=true`), which
is the service that collects it from the provider; the telemetry gateway carries metrics.
Reading logs from both would be two copies of one truth.

## Verification

```bash
npm run typecheck   # tsc --noEmit
npm test            # node --test: client, stream parsers, formatting, notebook document
npm run build       # typecheck + vite build
./scripts/smoke.sh  # serves dist/ and checks the shell, bundle and stylesheet
python3 scripts/check.py
```

`./scripts/e2e_console.sh` starts the real control plane (in-memory store), the real
telemetry gateway, the real notebook gateway and a real Python kernel, then drives
every console path through its own dev-server proxy: account registration, drain,
job submit, idempotent replay, reconciler progress, log ingest and replay, metric
ingest, session create, cell execution, a variable surviving from one cell to the
next, a restart clearing it, and the refusal of a cell without a ticket or after the
session was closed.
It needs the sibling checkouts and exits `0` with `SKIP` when they are absent.

## Boundaries

- No provider credentials, tokens or plaintext secrets in source, config or logs.
  The account form accepts a *reference* (`env:…`, `vault://…`, `secret:…`) and the
  control plane rejects anything else.
- No direct writes to tables another component owns; every mutation is an API call.
- No redefinition of a shared contract: the body shapes in `src/api/types.ts` mirror
  the services and are pinned by `tests/unit/client.test.ts`.

## Layout

```text
sean-console/
├── deploy/
│   ├── Dockerfile          multi-stage build, nginx runtime
│   └── nginx.conf          SPA fallback + the three proxies
├── scripts/
│   ├── check.py            hygiene, credentials, documentation links
│   ├── smoke.sh            serves dist/ and checks it is reachable
│   └── e2e_console.sh      real services end to end
├── src/
│   ├── api/                typed client, wire types, seeded fallback data
│   ├── components/         shell, metric cards, status indicators, event list
│   ├── lib/                formatting, SSE reader with reconnect cursor
│   ├── notebook/           document model (pure) and the session hook
│   ├── pages/              overview, training, notebooks, accounts
│   ├── App.tsx             hash router and page selection
│   ├── fonts.css           the self-hosted typefaces, served from public/fonts
│   └── styles.css          the console's own tokens, and the two code surfaces
└── tests/unit/             node:test suites
```

## Accounts

The accounts page is the operator's view of the cluster: which Modal workspaces are
registered, which state each one is in, and **which ones are failing**.

`State` is what the operator set — `active`, `standby`, `draining`, `disabled`.
`Health` is what the provider answered when asked, and it is not stored on the account:
only the provider can answer it, and the answer is true as of the moment it was asked.
The page keeps it in memory, so an "answered" badge is never a stale claim.

- **check** on a row asks the control plane to verify that account's credentials. A
  failing answer takes the account out of the cluster, and the banner at the top says so.
- **check all** asks about every account, which is what an operator wants after a token
  was revoked somewhere.
- A banner lists the accounts currently out of the cluster, because a machine that is
  gone should be visible without reading every row.

A verification result moves the account's state, which is the control plane's decision;
this page renders it and never edits the provider's answer.

### Adding an account: two ways in

A Modal account can be added from this page in two ways, and the difference matters:

- **paste a token** — the token id and secret go straight to the control plane, which
  forwards them to the provider that proves them and keeps them. Nothing proves a token
  twice, and neither this page nor the control plane stores one. The fields are cleared
  after every attempt, whatever the outcome: a secret left in a form is a secret in a
  screenshot.
- **log in with Modal** — the provider starts Modal's own token flow and this page shows
  the URL and the code. The operator approves in their browser, the token is created at
  Modal and sent to the provider, and the page polls until the flow lands. No token ever
  reaches the browser.

Both end as an account with a credential the provider holds, which is why the health
column treats them identically afterwards.

## Design system

The console is assembled from [Cloudscape](https://cloudscape.design): its visual refresh
stylesheet is imported once in `src/main.tsx`, and every page is built from
`AppLayout`, `ContentLayout`, `Container`, `Table`, `Form`, `StatusIndicator`, `Alert`,
`Flashbar`, `Tabs` and `Button` rather than hand-rolled widgets. `docs/design.md` maps each
need to its component and names the two surfaces Cloudscape has no component for — kernel
output and the CodeMirror cell. `skills/design-system/SKILL.md` says how to apply it.

The console still owns one token block, at the top of `src/styles.css`: the self-hosted
families, the spacing scale, and the code block's surfaces. Nothing outside that block may
name a colour, a radius or a font.

`scripts/check_design.py` enforces it and runs as part of `scripts/check.py`:

```
$ python3 scripts/check_design.py
{"checks": 36, "failures": 0}
```

It refuses a page that renders no Cloudscape component, an import of a library Cloudscape
replaced (`lucide-react`, `recharts`, `motion`), a `.awsui-*` override, a raw colour or
pixel radius outside the token block, and the global stylesheet missing from `main.tsx`.
A design system nobody can enforce is a document, not a system.

## Two packages, one repository

`src/` is the console application: the Vite build, the nginx image, everything a user opens.
`notebook/` is `sean-notebook`, the reusable editor and cell-rendering package
(React / CodeMirror 6) that used to live in a repository of its own. They share a repository
because they share a toolchain and an audience, and neither is deployed on its own.

The console does not depend on `notebook/` yet: the editor in `src/` predates the package. The
package builds on its own (`cd notebook && npm install && npm run build`) and is the thing to
adopt when the editor moves out of the application. Nothing in the console's build touches it,
so a broken package cannot break a deploy.
