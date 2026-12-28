# sean-notebook

Reusable notebook editor and cell rendering package.

- **Owner:** `@cloudsean/notebook-frontend`
- **Stack:** React / TypeScript / CodeMirror 6
- **Status:** core and components implemented. The ipynb document model, windowed rendering, cell
  reordering, revision autosave with conflict detection, gateway execution events and
  output sanitising work and are covered by `node --test`; the React components that
  mount them are not in this repository yet.

## Responsibilities

ipynb document model; revision autosave; gateway execution events; sanitized rich output.

## Boundaries

This repository implements only the scope above. It must not:

- Hold provider credentials, tokens or plaintext secrets in source, config or logs;
- Write to tables owned by another component (single write owner per table);
- Bypass the versioned contracts published by `sean-spec`;
- Deploy production or merge failing checks without explicit authorization.

## Acceptance criteria

Every criterion maps to a named test.

| Criterion | Test |
|---|---|
| Large notebook render | `renders one window of a large notebook` (5000 cells, 10 mounted) |
| Cell reorder | `moves a cell and keeps every id`, `moves a run of cells and keeps their order` |
| Reconnect | `a replay after a reconnect adds every output once` |
| Autosave conflict | `surfaces a conflict and rebases the next save onto the server revision` |
| Unsafe HTML blocked | `drops a script and the code inside it`, `refuses a javascript url and keeps a plain link`, `drops an iframe with its content` |
| Rendered components | `renders the cells of one window in document order`, `the editor renders its title, cell count and the add button`, `output html is sanitised before it reaches the DOM` |

## Verification

`pnpm install --frozen-lockfile; pnpm lint; pnpm test; pnpm build` (commands become mandatory once corresponding tooling is configured).

Repository checks (CI parity): `python3 scripts/check.py`.

## Layout

```text
sean-notebook/
├── .github/
│   ├── CODEOWNERS
│   ├── pull_request_template.md
│   └── workflows/
│       ├── ci.yml
│       └── release.yml
├── .gitignore
├── AGENTS.md
├── CHANGELOG.md
├── CONTRIBUTING.md
├── README.md
├── SECURITY.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── CONTRACTS.md
│   └── TEST_PLAN.md
├── package.json
├── pnpm-lock.yaml
├── src/
│   ├── autosave
│   ├── cells
│   ├── editor
│   ├── files
│   ├── kernel
│   ├── markdown
│   ├── outputs
│   ├── state
│   ├── terminal
│   ├── variables
│   ├── virtualization
│   └── workers
├── tests/
│   ├── e2e
│   └── unit
└── tsconfig.json
```

Directories are committed as boundaries for the phases listed in `docs/ROADMAP.md`.
Files named in the tree above are created by the phase that implements them; they
are intentionally absent while this is a skeleton.

## Local setup

```bash
npm ci
npm run typecheck   # tsc --noEmit, src only
npm test            # node --test 'tests/unit/*.test.ts'
python3 scripts/check.py
```

Node 22.18 or newer runs the TypeScript sources and tests directly, so the package
has no runtime dependency and no build step: it is published as source.

## Components

React 18, no bundler assumed: the package is TypeScript source and the components are
`.tsx`, compiled only for their own tests (`npm run test:components`), so a consumer's
bundler decides the rest.

| Component | What it does |
|---|---|
| `NotebookEditor` | title bar with cell count and autosave status, one page of cells, add-cell and paging |
| `CellList` | renders one window of cells (`visibleCells`), each with a reorder control and a source textarea |
| `OutputView` / `OutputList` | stream and error outputs as text, rich outputs through the sanitiser before `dangerouslySetInnerHTML` |

The editor takes `notebook` and `onChange`, so an autosave session, a conflict banner or a
history stack is the caller's shape, not a fixed one. `NotebookEditor` deliberately keeps
the source editor a `<textarea>`: CodeMirror is the console's dependency, and a package that
hard-codes it cannot be mounted anywhere else.

## How it works

- `src/document.ts` owns the ipynb model. `parseNotebook` accepts nbformat 4, keeps the
  cell ids of 4.5 documents and assigns stable ones for older files, so a reorder never
  looks like a delete plus an insert. Sources are stored as one string and written back
  as the line arrays Jupyter expects.
- `src/render.ts` answers "which cells should be mounted" (`visibleCells`,
  `windowForScroll` with overscan) and `measure` reports size facts without rendering.
- `src/reorder.ts` moves one cell, a cell by id, or a run of cells, keeping every id.
- `src/autosave.ts` keeps one write in flight and coalesces edits that arrive during it.
  A refused write arrives as `SaveConflictError` carrying the server revision and
  document; the session follows that revision so the retry is a rebase, not an
  overwrite. `rebaseReport` says which cells differ.
- `src/events.ts` folds gateway execution events into the document. Events are
  idempotent by per-cell sequence, so replaying an overlapping range after a reconnect
  adds each output once.
- `src/output.ts` sanitises kernel HTML against an allowlist: unknown tags are dropped,
  the content of `script`/`style`/`iframe`/`svg` goes with them, event handlers and
  `style` attributes are removed, and `javascript:`/`vbscript:`/non-image `data:` URLs
  are refused. Everything it blocks is reported, so the UI can say what it removed.
