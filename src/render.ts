import type { Cell, CellKind, Notebook } from "./document.ts";

/** A window of cells a virtualised list should mount. */
export interface CellWindow {
  readonly cells: readonly Cell[];
  readonly offset: number;
  readonly total: number;
  readonly hasMore: boolean;
}

export interface WindowOptions {
  readonly offset: number;
  readonly limit: number;
}

/**
 * Slices the cell list for rendering. A notebook with thousands of cells is
 * mounted one window at a time, so opening it costs the window rather than the
 * document.
 */
export function visibleCells(notebook: Notebook, options: WindowOptions): CellWindow {
  const total = notebook.cells.length;
  const limit = Math.max(0, Math.trunc(options.limit));
  const offset = Math.min(Math.max(0, Math.trunc(options.offset)), total);
  const end = Math.min(total, offset + limit);
  return {
    cells: notebook.cells.slice(offset, end),
    offset,
    total,
    hasMore: end < total,
  };
}

export interface NotebookSize {
  readonly cells: number;
  readonly sourceLines: number;
  readonly sourceChars: number;
  readonly outputs: number;
}

/** Cheap size facts for a status bar: no rendering, one pass over the document. */
export function measure(notebook: Notebook): NotebookSize {
  let sourceLines = 0;
  let sourceChars = 0;
  let outputs = 0;
  for (const cell of notebook.cells) {
    sourceChars += cell.source.length;
    sourceLines += cell.source === "" ? 0 : cell.source.split("\n").length;
    outputs += cell.outputs.length;
  }
  return { cells: notebook.cells.length, sourceLines, sourceChars, outputs };
}

/** Which cells a scroll position needs, given a fixed row height estimate. */
export function windowForScroll(notebook: Notebook, options: WindowOptions & { readonly overscan?: number }): CellWindow {
  const overscan = Math.max(0, Math.trunc(options.overscan ?? 5));
  const start = Math.max(0, options.offset - overscan);
  const limit = Math.max(0, options.limit) + overscan * 2;
  return visibleCells(notebook, { offset: start, limit });
}

export function cellsOfKind(notebook: Notebook, kind: CellKind): readonly Cell[] {
  return notebook.cells.filter((cell) => cell.kind === kind);
}
