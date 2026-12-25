# Architecture — sean-console

User and admin UI, including dataset catalog and optimization center.

## Role in the system

Owner: `@cloudsean/notebook-frontend`. Stack: React / TypeScript / Vite.

Generated API client; route permissions; SSE telemetry; notebook editor integration.

## Boundaries

Consumes versioned contracts only. Reads its own tables; every table has exactly
one write owner. Provider credentials stay behind the vault boundary and are
never exposed to user code.

## Acceptance tests

- Dataset upload/import/download.
- admin account drain.
- permissions.
- accessibility.
- large table virtualization.

## Status

Skeleton. See `docs/ROADMAP.md` for the phase that fills this in.
