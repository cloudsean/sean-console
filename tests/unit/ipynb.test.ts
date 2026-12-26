import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDocument, newCell, type NotebookDocument } from "../../src/notebook/model.ts";
import { fromIpynb, parseIpynb, toIpynb } from "../../src/notebook/ipynb.ts";

function documentWithCells(): NotebookDocument {
  const doc = emptyDocument("nb-1", "import torch\nprint(torch.cuda.is_available())");
  const second = newCell("%%markdown\n# Results");
  return { ...doc, cells: [...doc.cells, second] };
}

test("a code cell becomes an ipynb code cell with line-based source", () => {
  const ipynb = toIpynb(documentWithCells());
  assert.equal(ipynb.nbformat, 4);
  assert.equal(ipynb.cells.length, 2);
  const [code, markdown] = ipynb.cells;
  assert.equal(code?.cell_type, "code");
  assert.deepEqual(code?.source, ["import torch\n", "print(torch.cuda.is_available())"]);
  assert.equal(markdown?.cell_type, "markdown");
  assert.deepEqual(markdown?.source, ["# Results"]);
});

test("the notebook id travels in metadata so a stored file knows what it is", () => {
  const ipynb = toIpynb(documentWithCells());
  const sean = (ipynb.metadata as { sean?: { notebook_id?: string } }).sean;
  assert.equal(sean?.notebook_id, "nb-1");
});

test("a round trip keeps sources and cell types", () => {
  const original = documentWithCells();
  const restored = fromIpynb("nb-1", toIpynb(original));
  assert.equal(restored.cells.length, original.cells.length);
  assert.equal(restored.cells[0]?.source, original.cells[0]?.source);
  assert.ok(restored.cells[1]?.source.startsWith("%%markdown"));
  assert.equal(restored.running_cell_id, null);
});

test("streams and errors survive the round trip", () => {
  const doc = emptyDocument("nb-1", "1/0");
  const cell = { ...doc.cells[0]!, execution_count: 3, outputs: [
    { kind: "stream", name: "stdout", text: "before\n" },
    { kind: "error", ename: "ZeroDivisionError", evalue: "division by zero", traceback: ["line 1"] },
  ], status: "error" as const };
  const ipynb = toIpynb({ ...doc, cells: [cell] });
  const restored = fromIpynb("nb-1", ipynb);
  const outputs = restored.cells[0]!.outputs;
  assert.equal(outputs.length, 2);
  assert.equal(outputs[0]?.text, "before\n");
  assert.equal(outputs[1]?.ename, "ZeroDivisionError");
  assert.equal(restored.cells[0]?.status, "error");
  assert.equal(restored.cells[0]?.execution_count, 3);
});

test("an imported jupyter notebook keeps its own cell ids when it has them", () => {
  const restored = fromIpynb("nb-1", {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {},
    cells: [{ cell_type: "code", source: ["x = 1"], id: "jupyter-cell-1", execution_count: null, outputs: [] }],
  });
  assert.equal(restored.cells[0]?.id, "jupyter-cell-1");
  assert.equal(restored.cells[0]?.source, "x = 1");
});

test("an empty notebook still has one cell to type into", () => {
  const restored = fromIpynb("nb-1", { nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [] });
  assert.equal(restored.cells.length, 1);
});

test("a read document never claims to be mid-execution", () => {
  const restored = fromIpynb("nb-1", toIpynb(documentWithCells()));
  assert.equal(restored.running_cell_id, null);
  assert.ok(restored.cells.every((cell) => cell.status !== "running"));
});

test("parsing explains what is wrong instead of throwing", () => {
  assert.deepEqual(parseIpynb("{"), { ok: false, error: "the file is not JSON" });
  assert.deepEqual(parseIpynb("[]"), { ok: false, error: "the file is not a notebook document" });
  assert.deepEqual(parseIpynb("{}"), { ok: false, error: "the notebook has no nbformat" });
  const old = parseIpynb(JSON.stringify({ nbformat: 2, cells: [] }));
  assert.equal(old.ok, false);
  const noCells = parseIpynb(JSON.stringify({ nbformat: 4 }));
  assert.deepEqual(noCells, { ok: false, error: "the notebook has no cells array" });
  const good = parseIpynb(JSON.stringify({ nbformat: 3, nbformat_minor: 0, cells: [] }));
  assert.equal(good.ok, true);
});
