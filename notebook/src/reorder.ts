import { cellIndex, NotebookFormatError, type Notebook } from "./document.ts";

/**
 * Moves a cell, keeping every id. Reordering is the operation a user repeats most,
 * and an id that changes with the move would turn one drag into a delete plus an
 * insert for anyone watching the document.
 */
export function moveCell(notebook: Notebook, from: number, to: number): Notebook {
  const total = notebook.cells.length;
  if (from < 0 || from >= total) {
    throw new NotebookFormatError(`cannot move cell ${from} in a notebook of ${total} cells`);
  }
  if (to < 0 || to >= total) {
    throw new NotebookFormatError(`cannot move a cell to ${to} in a notebook of ${total} cells`);
  }
  if (from === to) {
    return notebook;
  }
  const cells = [...notebook.cells];
  const [moved] = cells.splice(from, 1);
  if (moved === undefined) {
    throw new NotebookFormatError(`cannot move cell ${from} in a notebook of ${total} cells`);
  }
  cells.splice(to, 0, moved);
  return { ...notebook, cells };
}

/** Moves one cell by id, which is what a drag handle knows. */
export function moveCellById(notebook: Notebook, id: string, to: number): Notebook {
  const from = cellIndex(notebook, id);
  if (from < 0) {
    throw new NotebookFormatError(`cell ${id} is not in the notebook`);
  }
  return moveCell(notebook, from, to);
}

export function moveCellUp(notebook: Notebook, id: string): Notebook {
  const from = cellIndex(notebook, id);
  if (from < 0) {
    throw new NotebookFormatError(`cell ${id} is not in the notebook`);
  }
  return from === 0 ? notebook : moveCell(notebook, from, from - 1);
}

export function moveCellDown(notebook: Notebook, id: string): Notebook {
  const from = cellIndex(notebook, id);
  if (from < 0) {
    throw new NotebookFormatError(`cell ${id} is not in the notebook`);
  }
  return from === notebook.cells.length - 1 ? notebook : moveCell(notebook, from, from + 1);
}

/** Moves a run of cells, so a multi-cell drag keeps its internal order. */
export function moveCells(notebook: Notebook, from: number, count: number, to: number): Notebook {
  if (count < 1 || from < 0 || from + count > notebook.cells.length) {
    throw new NotebookFormatError(`cannot move ${count} cells from ${from}`);
  }
  if (to < 0 || to > notebook.cells.length - count) {
    throw new NotebookFormatError(`cannot move ${count} cells to ${to}`);
  }
  if (from === to) {
    return notebook;
  }
  const cells = [...notebook.cells];
  const moved = cells.splice(from, count);
  cells.splice(to, 0, ...moved);
  return { ...notebook, cells };
}

/** The ids in document order, which is what an autosave payload can compare cheaply. */
export function cellOrder(notebook: Notebook): readonly string[] {
  return notebook.cells.map((cell) => cell.id);
}
