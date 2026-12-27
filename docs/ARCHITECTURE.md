# Architecture — sean-console

React 18 / TypeScript / Vite single-page app. It renders state it does not own: every
number on screen came from an HTTP response or an SSE frame in this session.

## Role in the system

```text
browser ──▶ sean-console (static bundle)
                 │  /api        ──▶ sean-control         jobs, accounts
                 │  /telemetry  ──▶ sean-observability   logs, metrics
                 └─ /notebook   ──▶ sean-notebook-gateway sessions, cells ──▶ sean-kernel
```

The proxies exist in `vite.config.ts` for development and in `deploy/nginx.conf` for a
deployed bundle, so the browser only ever talks to one origin and no CORS exception is
needed in either environment.

## Decisions

**A failure is a value, not an exception.** `Client` returns
`{ok, data?, error?, status?}`. A page that throws during render because one service is
down replaces the whole dashboard with a white screen; a page that shows the failure
keeps the rest usable. `tests/unit/client.test.ts` pins this, including a rejected
`fetch`.

**Seeded data is labelled.** When a service does not answer, the page falls back to
data in `src/api/demo.ts` and the shell shows a `demo data: <source>` pill. The seeded
objects use the real wire shape, so removing the fallback changes numbers, not layout.
A dashboard that invents numbers without saying so is a lie with a theme.

**SSE is read from `fetch`, not `EventSource`.** `EventSource` cannot send an
`Authorization` or a tenant header and both services require one. `src/lib/sse.ts`
reads the body, parses frames, and resumes with `?since=<last sequence>` after a drop,
which is what makes the servers' replay cursors useful.

**Two event shapes, two parsers.** The telemetry gateway publishes
`{sequence, level, message, fields, occurred_at}`; the notebook gateway publishes
`{sequence, kind, data, at}`. `parseChunk` and `parseSessionChunk` keep the difference
in one file instead of spreading `Record<string, unknown>` through the components.

**The control plane's nesting is preserved.** `Job.spec` is the whole submitted
document, so the GPU request lives at `spec.spec.resources.gpu`. Flattening it here
would work until the day the control plane adds a field, so the types mirror the
service and `scripts/e2e_console.sh` asserts the nesting against a live response.

**The document is a control-plane resource; the kernel is remote.**
`src/notebook/model.ts` is a pure reducer over an immutable document: insert, move,
delete, fold a stream event in, record the POST result. "Open on cloud" creates the
notebook through `POST /v1/notebooks` and the page then loads its stored document and
saves it back, debounced 400 ms, through `src/notebook/remote.ts`. `localStorage` stays as
the offline copy under the same key, so a tab that cannot reach the control plane still
keeps what was typed.

**Saves are revision-checked, not last-writer-wins.** Every save sends the revision it
loaded as `expected_revision`; a stale write comes back as `409` and
`classifySave` turns that into a `conflict` state that keeps the local text and says so in
the pill, instead of silently overwriting another editor. A failed save keeps the text
too and retries on the next edit. The kernel session is created on the first run and its
ticket is never persisted, because a ticket that outlives the tab is a token lying around
in storage. `tests/unit/notebook.test.ts`, `remote.test.ts` and `ipynb.test.ts` cover the
reducer, the port and the format without a browser or a kernel.

**The stream is authoritative while a cell runs, the POST repairs it.** Partial output
arrives over SSE before the `POST /execute` returns. The reducer therefore appends stream
output and lets `execution_finished` close the cell; `finishRun` only repairs the case
where the stream dropped (a cell still marked running, or a cell with no output at all),
so the normal path never duplicates a line. `finishRun does not duplicate output the
stream already delivered` is the test that keeps that honest.

**Cell output is rendered as text.** A kernel can return anything, including HTML the
user's code printed; the console shows text nodes and never `dangerouslySetInnerHTML`,
so an output cannot reach the console's origin or its build-time token. Rich rendering
would need an `<iframe sandbox>` and is deliberately not the default.

**The interface is Cloudscape's, the console supplies the state.** Every page is
composed from `@cloudscape-design/components` — `AppLayout` and `SideNavigation` for the
chrome, `ContentLayout` and `Header` for a page, `Container`, `Table`, `Form`,
`StatusIndicator`, `Alert`, `Flashbar`, `Tabs`, `CopyToClipboard` and `BarChart` for the
content — and the visual refresh stylesheet is imported once in `src/main.tsx`.
`src/styles.css` keeps only what Cloudscape does not ship in a consumable form: the three
self-hosted families, the spacing scale, and the code block's surfaces. No rule targets a
`.awsui-*` class, so a visual refresh is a dependency bump rather than a migration.

The one surface Cloudscape has no component for is the notebook cell: CodeMirror is
mounted inside a Cloudscape `Container` (with its border, radius and family from the token
block), and cell output stays a `<pre>` of text. The editor chunk is lazy-loaded and split
by `manualChunks`, so CodeMirror costs nothing until the Notebooks page opens, and
Cloudscape itself is split into its own chunk. Every page renders without a chart when the
data is absent; charts are Cloudscape's `BarChart`, icons are Cloudscape's `Icon`.

## What is deliberately absent

- **No cell-level history or undo beyond CodeMirror's own.** The document autosaves and
  the control plane keeps one revision trail per notebook, but the editor does not show a
  revision list yet, and there is no collaboration.
- **No `.ipynb` file picker.** `src/notebook/ipynb.ts` converts both ways and is the
  format the control plane stores, so a notebook downloaded from elsewhere can be pasted
  in, but there is no upload button and no download of the stored file yet.
- **No client-side metric history.** `/v1/metrics` returns the last value per series;
  the sparkline-style history the design sketches would need a range query the
  telemetry gateway does not expose.
- **No auth flow.** The console expects the edge to authenticate the user and inject
  the tenant/token build configuration. OIDC + PKCE belongs to `sean-auth` and the
  reverse proxy, not to this bundle.

## Boundaries

Consumes versioned contracts only. Reads its own tables; every table has exactly one
write owner. Provider credentials stay behind the vault boundary: the account form
submits a reference, never a token, and the control plane rejects raw ones.
