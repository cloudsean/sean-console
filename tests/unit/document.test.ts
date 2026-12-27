import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cellIndex,
  findCell,
  insertCell,
  newCell,
  newNotebook,
  NotebookFormatError,
  parseNotebook,
  removeCell,
  replaceCell,
  serializeNotebook,
  splitLines,
} from "../../src/document.ts";

const ipynb = JSON.stringify({
  nbformat: 4,
  nbformat_minor: 5,
  metadata: { kernelspec: { name: "python3", display_name: "Python 3" } },
  cells: [
    { id: "intro", cell_type: "markdown", metadata: {}, source: ["# Train\n", "a model"] },
    {
      id: "train",
      cell_type: "code",
      metadata: {},
      execution_count: 2,
      source: ["print('hi')\n", "raise SystemExit(1)"],
      outputs: [
        { output_type: "stream", name: "stdout", text: ["hi\n"] },
        {
          output_type: "execute_result",
          execution_count: 2,
          metadata: {},
          data: { "text/plain": ["42"], "text/html": ["<b>42</b>"] },
        },
        { output_type: "error", ename: "SystemExit", evalue: "1", traceback: ["line 1"] },
      ],
    },
  ],
});

test("parses an ipynb document into cells and outputs", () => {
  const notebook = parseNotebook(ipynb);
  assert.equal(notebook.nbformat, 4);
  assert.equal(notebook.cells.length, 2);

  const [first, second] = notebook.cells;
  assert.equal(first?.id, "intro");
  assert.equal(first?.kind, "markdown");
  assert.equal(first?.source, "# Train\na model");
  assert.deepEqual(first?.outputs, []);

  assert.equal(second?.id, "train");
  assert.equal(second?.executionCount, 2);
  assert.equal(second?.outputs.length, 3);
  assert.deepEqual(second?.outputs[0], { kind: "stream", name: "stdout", text: "hi\n" });
  assert.deepEqual(second?.outputs[1], {
    kind: "rich",
    data: { "text/plain": "42", "text/html": "<b>42</b>" },
    executionCount: 2,
  });
  assert.deepEqual(second?.outputs[2], {
    kind: "error",
    name: "SystemExit",
    message: "1",
    traceback: ["line 1"],
  });
});

test("assigns ids to an nbformat 4.2 document and keeps them unique", () => {
  const older = parseNotebook({
    nbformat: 4,
    nbformat_minor: 2,
    cells: [
      { cell_type: "code", source: "a = 1", outputs: [], execution_count: null },
      { cell_type: "code", source: "b = 2", outputs: [], execution_count: null },
      { id: "cell-1", cell_type: "raw", source: "", metadata: {} },
    ],
  });
  assert.deepEqual(
    older.cells.map((cell) => cell.id),
    ["cell-0", "cell-1", "cell-1-2"],
  );
});

test("round trips sources, outputs and cell order", () => {
  const original = parseNotebook(ipynb);
  const reencoded = parseNotebook(serializeNotebook(original));
  assert.deepEqual(reencoded.cells, original.cells);
  assert.deepEqual(reencoded.metadata, original.metadata);
});

test("rejects documents it cannot represent", () => {
  assert.throws(() => parseNotebook({ nbformat: 3, cells: [] }), NotebookFormatError);
  assert.throws(() => parseNotebook({ nbformat: 4 }), /no cells array/);
  assert.throws(() => parseNotebook({ nbformat: 4, cells: [{ cell_type: "widget" }] }), /unsupported cell_type/);
  assert.throws(() => parseNotebook("{not json"), /not valid JSON/);
});

test("edits cells by id and refuses ids it does not have", () => {
  const notebook = parseNotebook(ipynb);
  const edited = replaceCell(notebook, "intro", { source: "# Train harder" });
  assert.equal(findCell(edited, "intro")?.source, "# Train harder");
  assert.equal(cellIndex(edited, "train"), 1);

  const inserted = insertCell(edited, 1, newCell("code", "x = 1", "inserted"));
  assert.deepEqual(
    inserted.cells.map((cell) => cell.id),
    ["intro", "inserted", "train"],
  );
  assert.deepEqual(
    removeCell(inserted, "inserted").cells.map((cell) => cell.id),
    ["intro", "train"],
  );

  assert.throws(() => replaceCell(notebook, "missing", { source: "" }), /not in the notebook/);
  assert.throws(() => removeCell(notebook, "missing"), /not in the notebook/);
  assert.throws(() => insertCell(notebook, 5, newCell("code")), /cannot insert/);
});

test("splits source into the lines Jupyter writes", () => {
  assert.deepEqual(splitLines("a\nb\n"), ["a\n", "b\n"]);
  assert.deepEqual(splitLines("a\nb"), ["a\n", "b"]);
  assert.deepEqual(splitLines(""), []);
  assert.deepEqual(newNotebook().cells, []);
});
