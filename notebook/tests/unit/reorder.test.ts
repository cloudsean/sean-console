import assert from "node:assert/strict";
import { test } from "node:test";

import { cellOrder, moveCell, moveCellById, moveCellDown, moveCellUp, moveCells } from "../../src/reorder.ts";
import { newCell, newNotebook, NotebookFormatError } from "../../src/document.ts";

function notebook() {
  return newNotebook([
    newCell("markdown", "# title", "a"),
    newCell("code", "x = 1", "b"),
    newCell("code", "y = 2", "c"),
    newCell("markdown", "notes", "d"),
  ]);
}

test("moves a cell and keeps every id", () => {
  const moved = moveCell(notebook(), 0, 2);
  assert.deepEqual(cellOrder(moved), ["b", "c", "a", "d"]);
  assert.deepEqual(cellOrder(notebook()), ["a", "b", "c", "d"]);
});

test("moves a cell by id, up and down", () => {
  assert.deepEqual(cellOrder(moveCellById(notebook(), "d", 0)), ["d", "a", "b", "c"]);
  assert.deepEqual(cellOrder(moveCellUp(notebook(), "c")), ["a", "c", "b", "d"]);
  assert.deepEqual(cellOrder(moveCellDown(notebook(), "b")), ["a", "c", "b", "d"]);
});

test("a move that cannot go anywhere returns the same document", () => {
  const original = notebook();
  assert.equal(moveCellUp(original, "a"), original);
  assert.equal(moveCellDown(original, "d"), original);
  assert.equal(moveCell(original, 1, 1), original);
});

test("moves a run of cells and keeps their order", () => {
  const moved = moveCells(notebook(), 1, 2, 2);
  assert.deepEqual(cellOrder(moved), ["a", "d", "b", "c"]);
});

test("refuses a move the document cannot satisfy", () => {
  assert.throws(() => moveCell(notebook(), 4, 0), NotebookFormatError);
  assert.throws(() => moveCell(notebook(), 0, 9), NotebookFormatError);
  assert.throws(() => moveCellById(notebook(), "missing", 0), /not in the notebook/);
  assert.throws(() => moveCells(notebook(), 0, 5, 0), /cannot move 5 cells/);
});
