# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- React components: `NotebookEditor` (title bar, cell count, autosave status, add-cell and
  paging), `CellList` (one window of cells with reorder controls and a source textarea) and
  `OutputView`/`OutputList` (streams and errors as text, rich output sanitised before
  `dangerouslySetInnerHTML`). React 18 is a peer dependency; the components are compiled only
  for their own tests.
- `tsconfig.build.json` plus `npm run test:components`: JSX cannot run under Node's type
  stripping, so the component tests are rendered to static markup from compiled output.

- Repository skeleton: boundaries, ownership, contracts and acceptance criteria.
  No runtime behaviour.
- `src/document.ts`: the nbformat 4 document model. Parsing keeps 4.5 cell ids and
  assigns stable ids to older files, sources are stored as one string and written back
  as the line arrays Jupyter uses, and outputs are modelled as stream, rich and error.
- `src/render.ts`: windowed rendering (`visibleCells`, `windowForScroll` with overscan)
  so a notebook with thousands of cells mounts a page, plus `measure` for size facts.
- `src/reorder.ts`: move a cell, a cell by id, or a run of cells, keeping every id so a
  drag never looks like a delete plus an insert.
- `src/autosave.ts`: one write in flight with coalescing, and a conflict that carries the
  server revision and document instead of overwriting it; `rebaseReport` names the cells
  that differ.
- `src/events.ts`: gateway execution events folded into the document, idempotent by
  per-cell sequence so a reconnect cannot duplicate an output.
- `src/output.ts`: allowlist sanitiser for kernel HTML. Unknown tags are dropped, the
  content of `script`, `style`, `iframe`, `object`, `embed`, `noscript`, `template`,
  `svg` and `math` goes with them, event handlers and `style` are removed, and
  `javascript:`, `vbscript:` and non-image `data:` URLs are refused. Everything blocked
  is reported back.
- CI runs `npm ci`, `npm run typecheck` and `npm test` next to the repository checks.
