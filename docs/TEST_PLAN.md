# Test plan — sean-console

## Levels

| Level | Command | Uses real services | Purpose |
|---|---|---|---|
| Unit | `npm test` | no | Client envelopes, headers, SSE parsing, formatting |
| Build | `npm run build` | no | `tsc --noEmit` plus a production bundle |
| Smoke | `./scripts/smoke.sh` | no | The built bundle is served and its assets resolve |
| End-to-end | `./scripts/e2e_console.sh` | yes, locally | Every console path through the dev-server proxy |
| Hygiene | `python3 scripts/check.py` | no | Files, line endings, credentials, doc links |

## Unit (`tests/unit`, `node --test`)

- `client.test.ts` — `{items, page}` envelope, missing tenant/token headers, absolute
  URLs and path encoding, POST/PATCH bodies, a refused request returned as a value, a
  throwing `fetch` returned as a value, metrics and the notebook ticket/owner headers.
- `sse.test.ts` — frame parsing, multi-line `data:`, heartbeats and comments ignored,
  broken JSON ignored, both event shapes, defaults for a missing level or kind.
- `notebook.test.ts` — the document reducer: insert/move/delete, the last cell cannot be
  deleted, stream events land only in the running cell, `execution_finished` closes it,
  a failed or interrupted run is not a success, a restart clears counts but keeps output,
  `finishRun` repairs a dropped stream and never duplicates a delivered one, and drafts
  round-trip through storage while corrupt or foreign-version drafts load empty.
- `format.test.ts` — money compaction, hour/minutes buckets, percent clamping, relative
  time buckets, invalid timestamps.

## End-to-end (`scripts/e2e_console.sh`)

Starts `sean-control` (in-memory store, fake provider), `sean-observability`,
`sean-notebook-gateway` and a real Python kernel, then a Vite dev server whose proxies
point at them. Assertions, all made through the console's own origin:

1. The shell is served with a root element.
2. `GET /api/v1/jobs` returns the `{items, page}` envelope.
3. An account is created, keeps its GPU allow-list and `registered` state.
4. The account appears in the list; `PATCH` moves it to `draining`.
5. A duplicate workspace is refused with `409`.
6. A job is created; the same `Idempotency-Key` replays the same job.
7. The reconciler moves the job past `submitted`.
8. The listed job keeps the GPU its document requested (`spec.spec.resources.gpu`).
9. A telemetry event is accepted, replayed by the snapshot endpoint, and streamed over
   SSE.
10. A metric observation is accepted and its series is listed.
11. A notebook session is created; a cell prints `42` through the real kernel; the
    execution streams over SSE; a cell without a ticket is refused.
12. A variable set in one cell is visible in the next.
13. `POST /restart` answers `restarted` and the variable is gone afterwards.
14. `DELETE /v1/sessions/{id}` closes the session.
15. A closed session refuses further cells (404).

## Rules

- No test asserts on credentials, and no fixture contains a token, even a fake one that
  looks real.
- A test that cannot fail is removed, not kept for coverage.
- Timing assertions have generous bounds; assert on ordering and state, not on
  wall-clock milliseconds.

## Acceptance criteria for this component

| Criterion | Where it is proven |
|---|---|
| Dataset upload/import/download | not implemented; belongs to `sean-storage` |
| Admin account drain | `e2e_console.sh`: `PATCH state drains the account` |
| Permissions | `e2e_console.sh`: a cell without a ticket is refused |
| Accessibility | Cloudscape tables, forms and navigation carry the semantics and the labels; status keeps its word beside its colour; no automated audit yet |
| Large table virtualization | not implemented; Cloudscape tables and the `BarChart` render whole pages today |
