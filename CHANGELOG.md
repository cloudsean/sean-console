# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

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

### Changed

- README, AGENTS, architecture and test plan now describe implemented behaviour and
  the exact commands, replacing the skeleton text.
