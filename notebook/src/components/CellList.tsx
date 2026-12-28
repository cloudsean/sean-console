import type { Notebook } from "../document.ts";
import { visibleCells } from "../render.ts";
import { OutputList } from "./OutputView.tsx";

export interface CellListProps {
  readonly notebook: Notebook;
  readonly offset: number;
  readonly limit: number;
  readonly onSourceChange?: (id: string, source: string) => void;
  readonly onMove?: (id: string, direction: "up" | "down") => void;
}

/**
 * Renders one window of the notebook.
 *
 * The window is the point: a mount of a 5000 cell document costs the rows on screen,
 * because `visibleCells` decides what exists before React asks.
 */
export function CellList({ notebook, offset, limit, onSourceChange, onMove }: CellListProps) {
  const window = visibleCells(notebook, { offset, limit });
  if (notebook.cells.length === 0) {
    return <p className="sean-cell-list sean-cell-list--empty">This notebook has no cells yet.</p>;
  }
  return (
    <ol className="sean-cell-list" data-total={window.total} data-offset={window.offset}>
      {window.cells.map((cell, index) => {
        const position = window.offset + index + 1;
        return (
          <li key={cell.id} data-cell-id={cell.id} data-cell-kind={cell.kind} className={`sean-cell sean-cell--${cell.kind}`}>
            <header className="sean-cell__header">
              <span className="sean-cell__index">[{position}]</span>
              <span className="sean-cell__kind">{cell.kind}</span>
              {cell.executionCount === null ? null : (
                <span className="sean-cell__count">run {cell.executionCount}</span>
              )}
              {onMove ? (
                <span className="sean-cell__moves">
                  <button type="button" onClick={() => onMove(cell.id, "up")}>
                    move cell {position} up
                  </button>
                  <button type="button" onClick={() => onMove(cell.id, "down")}>
                    move cell {position} down
                  </button>
                </span>
              ) : null}
            </header>
            <textarea
              className="sean-cell__source"
              aria-label={`cell ${position} source`}
              value={cell.source}
              readOnly={onSourceChange === undefined}
              spellCheck={false}
              onChange={
                onSourceChange === undefined
                  ? undefined
                  : (event) => {
                      onSourceChange(cell.id, event.target.value);
                    }
              }
            />
            <OutputList outputs={cell.outputs} />
          </li>
        );
      })}
    </ol>
  );
}
