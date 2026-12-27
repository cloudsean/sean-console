import assert from "node:assert/strict";
import { test } from "node:test";

import { measure, visibleCells, windowForScroll } from "../../src/render.ts";
import { newCell, newNotebook } from "../../src/document.ts";

function bigNotebook(count: number) {
  const cells = Array.from({ length: count }, (_, index) =>
    newCell("code", `print(${index})\nvalue = ${index}`, `cell-${index}`),
  );
  return newNotebook(cells);
}

test("renders one window of a large notebook", () => {
  const notebook = bigNotebook(5000);
  const window = visibleCells(notebook, { offset: 4990, limit: 20 });
  assert.equal(window.total, 5000);
  assert.equal(window.offset, 4990);
  assert.equal(window.cells.length, 10);
  assert.equal(window.hasMore, false);
  assert.deepEqual(
    window.cells.map((cell) => cell.id),
    Array.from({ length: 10 }, (_, index) => `cell-${4990 + index}`),
  );
});

test("clamps a window that starts past the end or asks for nothing", () => {
  const notebook = bigNotebook(12);
  const past = visibleCells(notebook, { offset: 900, limit: 10 });
  assert.equal(past.offset, 12);
  assert.deepEqual(past.cells, []);
  assert.equal(past.hasMore, false);

  const empty = visibleCells(notebook, { offset: 0, limit: 0 });
  assert.deepEqual(empty.cells, []);
  assert.equal(empty.hasMore, true);

  const page = visibleCells(notebook, { offset: -4, limit: 5 });
  assert.equal(page.offset, 0);
  assert.equal(page.cells.length, 5);
});

test("overscans around a scroll position so a jump does not flash empty rows", () => {
  const notebook = bigNotebook(100);
  const window = windowForScroll(notebook, { offset: 50, limit: 10, overscan: 3 });
  assert.equal(window.offset, 47);
  assert.equal(window.cells.length, 16);
});

test("measures a notebook without rendering it", () => {
  const notebook = bigNotebook(3);
  assert.deepEqual(measure(notebook), {
    cells: 3,
    sourceLines: 6,
    sourceChars: 3 * "print(0)\nvalue = 0".length,
    outputs: 0,
  });
});
