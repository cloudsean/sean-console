# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- The interface is [Cloudscape](https://cloudscape.design). `@cloudscape-design/components`
  3.0.1442 and its visual refresh stylesheet replace the bespoke Supabase-derived
  stylesheet: `AppLayout` and `SideNavigation` carry the chrome, `ContentLayout` frames a
  page, and `Container`, `Table`, `Form`, `StatusIndicator`, `Alert`, `Flashbar`, `Tabs`,
  `CopyToClipboard` and `BarChart` carry the content. Page titles, column headers, button
  labels and endpoints are unchanged.
- `docs/design.md` is a Cloudscape spec: a component map, the two tokens the console still
  owns (the self-hosted families and the code surfaces), and the two surfaces Cloudscape
  has no component for — kernel output and the CodeMirror cell. `src/styles.css` drops from
  876 lines to a single token block and the editor's rules.
- `scripts/check_design.py` enforces the new contract instead of the old one: a page that
  renders no Cloudscape component, an import of a library Cloudscape replaced, a `.awsui-*`
  override, a raw colour or pixel radius outside the token block, a dark colour scheme, or
  the global stylesheet missing from `main.tsx` fails the build.
- Tables gained the states Cloudscape asks for: `loading` with `loadingText` while a
  service is being read, and an `empty` sentence that says what to do next. A refusal is
  now an `Alert` in the page and seeded data is a `Flashbar` in the app layout, so the
  `demo data` label follows an operator across pages instead of living in one sidebar.
- The notebook cell is CodeMirror inside a Cloudscape `Container`, rendered in the light
  theme rather than `oneDark`, with its border, radius and family from the token block.
- `scripts/smoke.sh` checks the token block's new face (`--font-mono`) because `--accent`
  is Cloudscape's now.

### Removed

- `lucide-react`, `recharts`, `motion` and `@codemirror/theme-one-dark`. Cloudscape ships
  the icons, the chart and the motion, so the bundle carries one visual language instead of
  two. Cloudscape is its own chunk in `vite.config.ts`; the editor chunk is still lazy.

### Added

- Serving page: runtimes `tgi`, `tei` and `llamacpp` in the picker, `cpu` in the GPU picker
  (an endpoint with no card, which the table calls `cpu` rather than an empty class), an
  `idle_timeout` field, an **Idle** column, and a **keep** button that touches the serving so
  the idle reaper does not release a worker underneath someone using it.

- A Serving page: start a model from the console (model or `alias://name`, runtime,
  quantization, GPU count, lease, optional sidecar), see every serving with its state,
  quantization, remaining lease and redacted endpoint, read the **model log** and the
  **sidecar log** side by side, ask for the tunnel URL again instead of starting a second
  GPU, and stop one. Aliases are defined and listed on the same page.
- The URL that carries the tunnel token is shown once, in a notice that says so, and is
  never put in component state that outlives the visit; the table only shows the redacted
  endpoint.

- The log view reads the control plane. `jobLogsPath` pointed at the telemetry gateway's
  `/logs/stream`, but a job's output belongs to the service that collects it from the
  provider — streaming a second copy from somewhere else is a copy that drifts. It is
  `/api/v1/jobs/{id}/logs?follow=true` now, and `scripts/e2e_console.sh` asserts that path
  replays a line and streams it.
- The console serves its own typefaces. Manrope, Inter and Source Code Pro are the
  families `docs/design.md` names, and they were neither loaded nor defined — the tokens
  pointed at each other, so every page rendered in a browser default. `src/fonts.css`
  declares the latin subset of each variable font from `public/fonts` (with `OFL.txt`),
  the token block names them over a system fallback, `index.html` preloads the body face,
  and `scripts/check_design.py` fails on a font CDN or a missing file.
- `scripts/check.py` no longer reads line endings in a file it cannot decode: a vendored
  font is not a text file, and a CRLF-looking byte in a glyph table was reported as a
  style failure.
- Two ways to add a Modal account from the accounts page: **paste a token**, which the
  control plane forwards to the provider and forgets, and **log in with Modal**, which
  shows Modal's own approval URL and code and polls until it lands. The token never
  reaches this browser and never touches the control plane's database.
- `Client.installCredential`, `Client.beginLogin` and `Client.loginState`, pinned by two
  tests.
- The accounts page shows **health beside state** and can check it: `check` on a row asks
  the control plane to verify that account with the provider, `check all` asks about every
  account, and a banner names the ones currently out of the cluster. Health is not stored
  on the account — only the provider can answer it, and a stale "ok" is worse than
  "not checked".
- `Client.checkAccount` and `Client.checkAllAccounts`, pinned by two tests.
- React 18 + TypeScript + Vite console with four pages: Overview, Training,
  Notebooks, Accounts.
- Typed client for `sean-control`, `sean-observability` and `sean-notebook-gateway`,
  returning failures as values instead of throwing into render.
- SSE reader over `fetch` with `?since=` resume, because `EventSource` cannot send the
  tenant or authorization headers both services require.
- Live job log tailing, job-state chart, metric series table, notebook cell runner with
  interrupt, and provider-account registration plus drain/disable/enable.
- `motion` for state-change animation, `lucide-react` for icons, `recharts` for charts.
- Seeded fallback data in the real wire shape, labelled `demo data` per source.
- `scripts/smoke.sh` (built bundle served) and `scripts/e2e_console.sh` (23 checks
  through the dev-server proxy against the real services and a real kernel).
- Unit tests for the client, both stream parsers and formatting (`node --test`).
- `deploy/Dockerfile` and `deploy/nginx.conf` for a static deployment with the three
  proxies and an SPA fallback.
- A real notebook editor: CodeMirror 6 cells, run one or all, interrupt, restart, close,
  clear outputs, move and delete cells, Shift-Enter to run, autosave to `localStorage`.
- A pure notebook reducer (`src/notebook/model.ts`) with 24 unit tests, and five more
  end-to-end checks: namespace persistence between cells, restart clearing it, close, and
  the refusal of a cell after close.
- Code splitting: CodeMirror loads only with the Notebooks page.

- Notebook documents persist on the control plane: "open on cloud" creates the
  notebook, the editor loads the stored document and saves it back debounced 400 ms,
  with `expected_revision` so a second editor gets a visible `conflict` instead of a
  silent overwrite. `localStorage` remains the offline copy.
- `src/notebook/ipynb.ts` converts the document to and from the `.ipynb` (nbformat 4.5)
  the control plane stores, with the notebook id in `metadata.sean`, and
  `src/notebook/remote.ts` is the load/save port with `classifySave` naming the
  saved/conflict/failed outcomes. 15 unit tests cover both.
- The notebook header shows the stored revision and the save state (saved, saving,
  conflict, not saved) with the failure reason on hover.

- A **train** button on the Notebooks page: it submits the stored document as a training
  job through `POST /v1/notebooks/{id}/training`, reports the job id and whether an
  existing job was reused, and is disabled until the notebook is open on the control plane
  (the job pins the revision the server holds). The client generates the idempotency key
  (`newIdempotencyKey`), so a double click is one job.
- `scripts/e2e_console.sh` gained six checks for that flow, including the double-click
  replay and that the created job's entrypoint and pinned revision are what the console
  saved — 34 checks in total.

### Changed

- `scripts/e2e_console.sh` refuses to run when another process already holds its console
  port: the wait for the shell used to succeed against a stale server, and the run then
  tested a build that was not this checkout.
- README, AGENTS, architecture and test plan now describe implemented behaviour and
  the exact commands, replacing the skeleton text.
