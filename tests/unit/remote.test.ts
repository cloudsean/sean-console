import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDocument, newCell } from "../../src/notebook/model.ts";
import { classifySave, remoteNotebook, type NotebookSource } from "../../src/notebook/remote.ts";
import type { Result } from "../../src/api/client.ts";
import type { StoredNotebook } from "../../src/api/types.ts";

function stored(overrides: Partial<StoredNotebook> = {}): StoredNotebook {
  return {
    id: "nb-1",
    tenant_id: "t-1",
    name: "research",
    state: "active",
    revision: 7,
    owner_subject: "owner",
    idle_timeout: "15m",
    document_size: 0,
    last_activity_at: "2026-06-21T00:00:00Z",
    created_at: "2026-06-21T00:00:00Z",
    updated_at: "2026-06-21T00:00:00Z",
    ...overrides,
  };
}

function sourceWith(get: Result<StoredNotebook>, save: Result<StoredNotebook>): NotebookSource & { calls: { id: string; revision?: number }[] } {
  const calls: { id: string; revision?: number }[] = [];
  return {
    calls,
    async getNotebook() {
      return get;
    },
    async saveNotebook(id, _document, expectedRevision) {
      calls.push({ id, revision: expectedRevision });
      return save;
    },
  };
}

test("a stored document loads with the revision that guards the next save", async () => {
  const doc = emptyDocument("nb-1", "print(1)");
  const storedDoc = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: { sean: { notebook_id: "nb-1" } },
    cells: [{ cell_type: "code", source: ["print(1)"], outputs: [], execution_count: null, metadata: {} }],
  };
  const source = sourceWith({ ok: true, data: stored({ document: storedDoc }) }, { ok: true, data: stored() });
  const loaded = await remoteNotebook(source, "nb-1").load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data?.revision, 7);
  assert.equal(loaded.data?.document?.cells.length, 1);
  assert.equal(loaded.data?.document?.cells[0]?.source, doc.cells[0]?.source);
});

test("a row with no document yet loads as an empty document, not as an error", async () => {
  const source = sourceWith({ ok: true, data: stored({ revision: 0 }) }, { ok: true, data: stored() });
  const loaded = await remoteNotebook(source, "nb-1").load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data?.document, null);
  assert.equal(loaded.data?.revision, 0);
});

test("a read failure is passed through with its status", async () => {
  const source = sourceWith({ ok: false, status: 404, error: "notebook not found" }, { ok: true, data: stored() });
  const loaded = await remoteNotebook(source, "nb-missing").load();
  assert.equal(loaded.ok, false);
  assert.equal(loaded.status, 404);
  assert.equal(loaded.error, "notebook not found");
});

test("a save sends the loaded revision and returns the new one", async () => {
  const doc = emptyDocument("nb-1", "a = 1");
  doc.cells.push(newCell("%%markdown\nnotes"));
  const source = sourceWith({ ok: true, data: stored() }, { ok: true, data: stored({ revision: 8 }) });
  const result = await remoteNotebook(source, "nb-1").save(doc, 7);
  assert.equal(result.ok, true);
  assert.equal(result.data?.revision, 8);
  assert.deepEqual(source.calls, [{ id: "nb-1", revision: 7 }]);
});

test("a rejected save keeps the status so the caller can tell a conflict from an outage", async () => {
  const source = sourceWith({ ok: true, data: stored() }, { ok: false, status: 409, error: "revision 7 is stale" });
  const result = await remoteNotebook(source, "nb-1").save(emptyDocument("nb-1", "x"), 7);
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
});

test("classifySave names the three outcomes the hook behaves differently on", () => {
  assert.deepEqual(classifySave({ ok: true, data: { revision: 3 } }), { kind: "saved", revision: 3 });
  const conflict = classifySave({ ok: false, status: 409, error: "stale" });
  assert.equal(conflict.kind, "conflict");
  assert.match(conflict.kind === "conflict" ? conflict.message : "", /not written over/);
  const failed = classifySave({ ok: false, status: 503, error: "control plane unavailable" });
  assert.equal(failed.kind, "failed");
  assert.equal(failed.kind === "failed" ? failed.message : "", "control plane unavailable");
});

test("a save with no error text still reports a failure the user can read", () => {
  const outcome = classifySave({ ok: false, status: 500 });
  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.kind === "failed" ? outcome.message : "", "the notebook could not be saved");
});
