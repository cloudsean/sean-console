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

**Motion is used for state change, not decoration.** `motion` drives the metric
counters, the animated active-nav marker (`layoutId`), row entrance and the log list's
`AnimatePresence`, so an arriving log line and a changing state are visibly different
from a re-render. Charts are `recharts`; icons are `lucide-react`; nothing else is
imported, and every page renders without a chart if the data is absent.

## What is deliberately absent

- **No notebook editor yet.** The Notebooks page runs one cell against one session and
  streams its output. CodeMirror, cell history, and autosave are the next slice; the
  current page proves the execution path instead of pretending to be an editor.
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
