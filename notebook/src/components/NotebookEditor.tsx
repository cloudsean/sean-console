import { useState } from "react";

import { insertCell, newCell, replaceCell, type Notebook } from "../document.ts";
import { moveCellDown, moveCellUp } from "../reorder.ts";
import { visibleCells } from "../render.ts";
import { CellList } from "./CellList.tsx";

export interface NotebookEditorProps {
  readonly notebook: Notebook;
  readonly onChange: (notebook: Notebook) => void;
  readonly title?: string;
  readonly pageSize?: number;
  /** What the autosave session last said, shown as is: "saved", "saving", a conflict. */
  readonly status?: string;
}

/**
 * The editor shell: a title bar, one page of cells, and the two edits that need no
 * CodeMirror — reordering and adding a cell. Source editing is a textarea so this package
 * stays mountable anywhere; the console swaps in its CodeMirror cell when it has one.
 */
export function NotebookEditor({
  notebook,
  onChange,
  title = "Notebook",
  pageSize = 40,
  status,
}: NotebookEditorProps) {
  const [offset, setOffset] = useState(0);
  const window = visibleCells(notebook, { offset, limit: pageSize });

  const move = (id: string, direction: "up" | "down") => {
    onChange(direction === "up" ? moveCellUp(notebook, id) : moveCellDown(notebook, id));
  };

  const edit = (id: string, source: string) => {
    onChange(replaceCell(notebook, id, { source }));
  };

  const add = () => {
    onChange(insertCell(notebook, notebook.cells.length, newCell("code")));
  };

  return (
    <section className="sean-notebook">
      <header className="sean-notebook__bar">
        <h1 className="sean-notebook__title">{title}</h1>
        <span className="sean-notebook__count">{notebook.cells.length} cells</span>
        {status === undefined ? null : <span className="sean-notebook__status">{status}</span>}
        <button type="button" className="sean-notebook__add" onClick={add}>
          add cell
        </button>
      </header>
      <CellList
        notebook={notebook}
        offset={window.offset}
        limit={pageSize}
        onSourceChange={edit}
        onMove={move}
      />
      {window.hasMore ? (
        <button type="button" className="sean-notebook__more" onClick={() => setOffset(offset + pageSize)}>
          show more cells
        </button>
      ) : null}
      {window.offset > 0 ? (
        <button type="button" className="sean-notebook__less" onClick={() => setOffset(Math.max(0, offset - pageSize))}>
          show earlier cells
        </button>
      ) : null}
    </section>
  );
}
