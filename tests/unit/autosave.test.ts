import assert from "node:assert/strict";
import { test } from "node:test";

import { Autosave, rebaseReport, SaveConflictError, type SaveRequest, type SaveResponse } from "../../src/autosave.ts";
import { newCell, newNotebook } from "../../src/document.ts";

function notebookWith(source: string) {
  return newNotebook([newCell("code", source, "cell-1")]);
}

function deferred() {
  let release: (value: SaveResponse) => void = () => {};
  const promise = new Promise<SaveResponse>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

test("coalesces edits that arrive while a save is running", async () => {
  const requests: SaveRequest[] = [];
  const gate = deferred();
  const autosave = new Autosave(async (request) => {
    requests.push(request);
    if (requests.length === 1) {
      return gate.promise;
    }
    return { revision: request.baseRevision + 1 };
  }, 1);

  const first = autosave.save(notebookWith("a = 1"));
  const second = autosave.save(notebookWith("a = 2"));
  const third = autosave.save(notebookWith("a = 3"));
  assert.equal(autosave.saving, true);

  gate.release({ revision: 2 });
  const results = await Promise.all([first, second, third]);

  assert.equal(autosave.saves, 2, "three edits must cost two writes");
  assert.deepEqual(
    requests.map((request) => request.baseRevision),
    [1, 2],
  );
  assert.equal(requests[1]?.notebook.cells[0]?.source, "a = 3", "the newest edit is the one written");
  for (const result of results) {
    assert.equal(result.status, "saved");
  }
  assert.equal(autosave.revision, 3);
});

test("surfaces a conflict and rebases the next save onto the server revision", async () => {
  const remote = notebookWith("remote = true");
  const seen: SaveRequest[] = [];
  const autosave = new Autosave(async (request) => {
    seen.push(request);
    if (request.baseRevision === 1) {
      throw new SaveConflictError(7, remote);
    }
    return { revision: request.baseRevision + 1 };
  }, 1);

  const conflicted = await autosave.save(notebookWith("local = true"));
  assert.equal(conflicted.status, "conflict");
  assert.equal(conflicted.revision, 7);
  if (conflicted.status === "conflict") {
    assert.equal(conflicted.notebook?.cells[0]?.source, "remote = true");
  }
  assert.equal(autosave.revision, 7, "the session follows the server so the retry can land");

  const retried = await autosave.save(notebookWith("rebased = true"));
  assert.equal(retried.status, "saved");
  assert.equal(seen[1]?.baseRevision, 7);
  assert.equal(autosave.revision, 8);
});

test("rejects a save whose transport failed instead of reporting success", async () => {
  const autosave = new Autosave(async () => {
    throw new Error("network down");
  });
  await assert.rejects(() => autosave.save(notebookWith("x")), /network down/);
});

test("reports what a conflicting remote document changed", () => {
  const local = newNotebook([
    newCell("code", "mine", "shared"),
    newCell("code", "local only", "local"),
    newCell("code", "edited here", "edited"),
  ]);
  const remote = newNotebook([
    newCell("code", "theirs", "shared"),
    newCell("code", "remote only", "remote"),
    newCell("code", "edited there", "edited"),
  ]);
  const report = rebaseReport(local, remote);
  assert.deepEqual(report.remoteOnly, ["remote"]);
  assert.deepEqual(report.localOnly, ["local"]);
  assert.deepEqual(report.differing, ["shared", "edited"]);
});
