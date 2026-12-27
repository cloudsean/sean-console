import assert from "node:assert/strict";
import { test } from "node:test";

import { applyEvent, applyEvents, emptyExecutionState, type ExecutionEvent } from "../../src/events.ts";
import { findCell, newCell, newNotebook } from "../../src/document.ts";

function notebook() {
  return newNotebook([newCell("code", "print(1)", "cell-1"), newCell("markdown", "hello", "cell-2")]);
}

function started(sequence: number, count = 1): ExecutionEvent {
  return { type: "execution_started", cellId: "cell-1", executionCount: count, sequence };
}

function output(sequence: number, text: string): ExecutionEvent {
  return { type: "output", cellId: "cell-1", output: { kind: "stream", name: "stdout", text }, sequence };
}

test("folds started, output and finished into the cell", () => {
  const batch = applyEvents(notebook(), emptyExecutionState, [
    started(1, 3),
    output(2, "hi\n"),
    { type: "execution_finished", cellId: "cell-1", status: "ok", executionCount: 3, sequence: 3 },
  ]);
  const cell = findCell(batch.notebook, "cell-1");
  assert.equal(batch.applied, 3);
  assert.equal(cell?.executionCount, 3);
  assert.deepEqual(cell?.outputs, [{ kind: "stream", name: "stdout", text: "hi\n" }]);
});

test("starting a run clears the previous outputs", () => {
  const first = applyEvents(notebook(), emptyExecutionState, [started(1), output(2, "old\n")]);
  const second = applyEvent(first.notebook, first.state, started(3, 2));
  assert.deepEqual(findCell(second.notebook, "cell-1")?.outputs, []);
  assert.equal(findCell(second.notebook, "cell-1")?.executionCount, 2);
});

test("a replay after a reconnect adds every output once", () => {
  const original = applyEvents(notebook(), emptyExecutionState, [started(1), output(2, "first\n")]);
  const replayed = applyEvents(original.notebook, original.state, [
    started(1),
    output(2, "first\n"),
    output(3, "second\n"),
  ]);
  assert.equal(replayed.applied, 1, "only the unseen output is applied");
  assert.equal(replayed.skipped.length, 2);
  assert.deepEqual(
    findCell(replayed.notebook, "cell-1")?.outputs.map((entry) => (entry.kind === "stream" ? entry.text : "")),
    ["first\n", "second\n"],
  );
});

test("skips events for a cell that is no longer in the document", () => {
  const result = applyEvent(notebook(), emptyExecutionState, {
    type: "output",
    cellId: "deleted",
    output: { kind: "stream", name: "stdout", text: "gone" },
    sequence: 1,
  });
  assert.equal(result.applied, false);
  assert.match(result.reason ?? "", /no longer in the notebook/);
});

test("does not attach outputs to a markdown cell", () => {
  const result = applyEvents(notebook(), emptyExecutionState, [
    { type: "output", cellId: "cell-2", output: { kind: "stream", name: "stdout", text: "x" }, sequence: 1 },
  ]);
  assert.equal(result.applied, 0);
  assert.deepEqual(findCell(result.notebook, "cell-2")?.outputs, []);
  assert.match(result.skipped[0] ?? "", /not a code cell/);
});
