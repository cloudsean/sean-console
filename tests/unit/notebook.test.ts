import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySessionEvent,
  beginRun,
  clearOutputs,
  documentSources,
  emptyDocument,
  failRun,
  finishRun,
  insertCell,
  loadDocument,
  moveCell,
  newCell,
  removeCell,
  saveDocument,
  setSource,
  storageKey,
  type NotebookDocument,
  type Storage,
} from "../../src/notebook/model.ts";

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function doc(source = "print(1)"): NotebookDocument {
  return emptyDocument("nb", source, "2024-01-01T00:00:00.000Z");
}

/** A document whose only cell is already running, so the stream has a target. */
function running(source = "print(1)"): NotebookDocument {
  const document = doc(source);
  return beginRun(document, document.cells[0]!.id);
}

test("a new document has exactly one cell", () => {
  const document = doc();
  assert.equal(document.cells.length, 1);
  assert.equal(document.cells[0]?.source, "print(1)");
  assert.equal(document.cells[0]?.status, "idle");
});

test("insertCell places a cell after the given one and appends when unknown", () => {
  const first = doc();
  const id = first.cells[0]!.id;
  const second = insertCell(first, id, newCell("print(2)", "cell-b"));
  assert.deepEqual(second.cells.map((cell) => cell.id), [id, "cell-b"]);

  const appended = insertCell(second, "missing", newCell("print(3)", "cell-c"));
  assert.deepEqual(appended.cells.map((cell) => cell.id), [id, "cell-b", "cell-c"]);
});

test("removing the only cell clears it instead of leaving an empty editor", () => {
  const first = doc();
  const id = first.cells[0]!.id;
  const removed = removeCell(first, id);
  assert.equal(removed.cells.length, 1);
  assert.equal(removed.cells[0]?.source, "");
  assert.equal(removed.cells[0]?.id, id);
});

test("removeCell deletes one of several", () => {
  const base = insertCell(doc(), doc().cells[0]!.id, newCell("", "cell-b"));
  const removed = removeCell(base, "cell-b");
  assert.equal(removed.cells.length, 1);
  assert.equal(removed.cells.some((cell) => cell.id === "cell-b"), false);
});

test("moveCell swaps neighbours and refuses to leave the list", () => {
  const first = doc();
  const base = insertCell(first, first.cells[0]!.id, newCell("", "cell-b"));
  const firstId = base.cells[0]!.id;
  const moved = moveCell(base, "cell-b", -1);
  assert.deepEqual(moved.cells.map((cell) => cell.id), ["cell-b", firstId]);
  assert.equal(moveCell(base, firstId, -1), base);
  assert.equal(moveCell(base, "cell-b", 1), base);
});

test("setSource is a no-op when the text did not change", () => {
  const base = doc("print(1)");
  const id = base.cells[0]!.id;
  assert.equal(setSource(base, id, "print(1)"), base);
  assert.equal(setSource(base, id, "print(2)").cells[0]?.source, "print(2)");
});

test("an output lands in the running cell and nowhere else", () => {
  const base = insertCell(doc(), doc().cells[0]!.id, newCell("print(2)", "cell-b"));
  const firstId = base.cells[0]!.id;
  const running = beginRun(base, firstId);
  const withOutput = applySessionEvent(running, {
    sequence: 1,
    kind: "output",
    data: { output: { kind: "stream", name: "stdout", text: "1\n" } },
  });
  assert.equal(withOutput.cells[0]?.outputs.length, 1);
  assert.equal(withOutput.cells[0]?.outputs[0]?.text, "1\n");
  assert.equal(withOutput.cells[1]?.outputs.length, 0);
});

test("an output with no running cell is ignored", () => {
  const base = doc();
  const ignored = applySessionEvent(base, { sequence: 1, kind: "output", data: { output: { kind: "stream", text: "x" } } });
  assert.equal(ignored, base);
});

test("execution_finished records the count, the duration and clears the run", () => {
  const base = running();
  const finished = applySessionEvent(base, {
    sequence: 2,
    kind: "execution_finished",
    data: { execution_count: 7, status: "ok", duration_seconds: 0.25, truncated: false },
  });
  assert.equal(finished.cells[0]?.status, "ok");
  assert.equal(finished.cells[0]?.execution_count, 7);
  assert.equal(finished.cells[0]?.duration_seconds, 0.25);
  assert.equal(finished.running_cell_id, null);
});

test("a failed execution is an error state, not a silent success", () => {
  const base = running();
  const failed = applySessionEvent(base, {
    sequence: 3,
    kind: "execution_finished",
    data: { execution_count: 1, status: "error", duration_seconds: 0.1 },
  });
  assert.equal(failed.cells[0]?.status, "error");
});

test("execution_failed carries the message onto the cell", () => {
  const base = running();
  const failed = applySessionEvent(base, { sequence: 4, kind: "execution_failed", data: { error: "kernel is gone" } });
  assert.equal(failed.cells[0]?.status, "error");
  assert.equal(failed.cells[0]?.error, "kernel is gone");
  assert.equal(failed.running_cell_id, null);
});

test("interrupt clears the running marker", () => {
  const base = running();
  const interrupted = applySessionEvent(base, { sequence: 5, kind: "interrupt_requested" });
  assert.equal(interrupted.running_cell_id, null);
  assert.equal(interrupted.cells[0]?.error, "interrupted");
});

test("a kernel restart clears the counts but keeps what was printed", () => {
  const base = running();
  const withOutput = applySessionEvent(base, { sequence: 1, kind: "output", data: { output: { kind: "stream", text: "hi\n" } } });
  const restarted = applySessionEvent(withOutput, { sequence: 6, kind: "kernel_restarted" });
  assert.equal(restarted.cells[0]?.execution_count, null);
  assert.equal(restarted.cells[0]?.status, "idle");
  assert.equal(restarted.cells[0]?.outputs.length, 1);
});

test("finishRun repairs a cell whose stream never delivered anything", () => {
  const base = running("print(42)");
  const repaired = finishRun(base, base.cells[0]!.id, {
    status: "ok",
    outputs: [{ kind: "stream", name: "stdout", text: "42\n" }],
    execution_count: 1,
    duration_seconds: 0.2,
    truncated: false,
  });
  assert.equal(repaired.cells[0]?.outputs.length, 1);
  assert.equal(repaired.cells[0]?.status, "ok");
  assert.equal(repaired.running_cell_id, null);
});

test("finishRun does not duplicate output the stream already delivered", () => {
  const first = doc("print(42)");
  const id = first.cells[0]!.id;
  const started = beginRun(first, id);
  const streamed = applySessionEvent(started, { sequence: 1, kind: "output", data: { output: { kind: "stream", text: "42\n" } } });
  const finished = applySessionEvent(streamed, {
    sequence: 2,
    kind: "execution_finished",
    data: { execution_count: 1, status: "ok", duration_seconds: 0.2 },
  });
  const after = finishRun(finished, id, {
    status: "ok",
    outputs: [{ kind: "stream", name: "stdout", text: "42\n" }],
    execution_count: 1,
    duration_seconds: 0.2,
    truncated: false,
  });
  assert.equal(after.cells[0]?.outputs.length, 1);
});

test("failRun records a transport failure on the cell", () => {
  const first = running();
  const id = first.cells[0]!.id;
  const failed = failRun(first, id, "connection refused");
  assert.equal(failed.cells[0]?.status, "error");
  assert.equal(failed.cells[0]?.error, "connection refused");
  assert.equal(failed.running_cell_id, null);
});

test("clearOutputs empties every cell but keeps the source", () => {
  const started = running("print(1)");
  const withOutput = applySessionEvent(started, { sequence: 1, kind: "output", data: { output: { kind: "stream", text: "1\n" } } });
  const cleared = clearOutputs(withOutput);
  assert.equal(cleared.cells[0]?.outputs.length, 0);
  assert.equal(cleared.cells[0]?.source, "print(1)");
});

test("a saved draft round-trips and forgets that a cell was running", () => {
  const storage = memory();
  saveDocument(storage, running("print(1)"));
  assert.ok(storage.data.has(storageKey("nb")));
  const loaded = loadDocument(storage, "nb");
  assert.equal(loaded.cells[0]?.source, "print(1)");
  assert.equal(loaded.running_cell_id, null);
});

test("a corrupt draft loads as an empty notebook", () => {
  const storage = memory();
  storage.setItem(storageKey("nb"), "{not json");
  assert.equal(loadDocument(storage, "nb").cells.length, 1);
  assert.equal(loadDocument(storage, "nb").cells[0]?.source, "");
});

test("a draft from another version is discarded, and unusable cells are dropped", () => {
  const storage = memory();
  storage.setItem(storageKey("nb"), JSON.stringify({ version: 2, cells: [{ id: "a", source: "x" }] }));
  assert.equal(loadDocument(storage, "nb").cells[0]?.source, "");

  storage.setItem(
    storageKey("nb"),
    JSON.stringify({ version: 1, cells: [{ id: "a", source: "keep" }, { id: 1 }, null] }),
  );
  const loaded = loadDocument(storage, "nb");
  assert.equal(loaded.cells.length, 1);
  assert.equal(loaded.cells[0]?.source, "keep");
});

test("an empty storage starts a fresh notebook", () => {
  const loaded = loadDocument(memory(), "brand-new");
  assert.equal(loaded.id, "brand-new");
  assert.equal(loaded.cells.length, 1);
});

test("documentSources drops blank cells", () => {
  const base = doc("print(1)");
  const withBlank = insertCell(base, base.cells[0]!.id, newCell("   ", "cell-b"));
  assert.deepEqual(documentSources(withBlank), ["print(1)"]);
});
