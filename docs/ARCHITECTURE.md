# Architecture — sean-notebook

Reusable notebook editor and cell rendering package.

## Role in the system

Owner: `@cloudsean/notebook-frontend`. Stack: React / TypeScript / CodeMirror 6.

ipynb document model; revision autosave; gateway execution events; sanitized rich output.

## Boundaries

Consumes versioned contracts only. Reads its own tables; every table has exactly
one write owner. Provider credentials stay behind the vault boundary and are
never exposed to user code.

## Acceptance tests

- Large notebook render.
- cell reorder.
- reconnect.
- autosave conflict.
- unsafe HTML blocked.

## Status

Skeleton. See `docs/ROADMAP.md` for the phase that fills this in.
