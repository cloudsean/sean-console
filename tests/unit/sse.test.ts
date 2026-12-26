import assert from "node:assert/strict";
import { test } from "node:test";
import { eventData, parseChunk, parseSessionChunk } from "../../src/lib/sse.ts";

test("eventData reads data lines and joins a multi-line payload", () => {
  assert.deepEqual(eventData('event: log\ndata: {"a":1}'), { a: 1 });
  assert.deepEqual(eventData('data: {"a":1,\ndata: "b":2}'), { a: 1, b: 2 });
});

test("eventData ignores heartbeats, comments and broken json", () => {
  assert.equal(eventData(": keep-alive"), null);
  assert.equal(eventData("event: ping"), null);
  assert.equal(eventData("data: {not json"), null);
});

test("parseChunk maps a telemetry event onto the console's shape", () => {
  const chunk =
    'id: 4\nevent: log\ndata: {"id":"e1","tenant_id":"acme","job_id":"job-1","worker_id":"w1","worker_seq":4,' +
    '"sequence":4,"level":"warn","message":"dataloader is starving","fields":{"core":0.92},' +
    '"occurred_at":"2024-05-06T07:08:09Z"}';
  const event = parseChunk(chunk);
  assert.equal(event?.sequence, 4);
  assert.equal(event?.job_id, "job-1");
  assert.equal(event?.level, "warn");
  assert.equal(event?.message, "dataloader is starving");
  assert.deepEqual(event?.fields, { core: 0.92 });
});

test("parseChunk defaults a missing level to info and requires a sequence", () => {
  assert.equal(parseChunk('data: {"job_id":"job-1","message":"hi"}'), null);
  assert.equal(parseChunk('data: {"sequence":2,"message":"hi"}')?.level, "info");
});

test("parseSessionChunk reads a gateway session event", () => {
  const event = parseSessionChunk('data: {"sequence":3,"kind":"output","data":{"output":{"text":"42\\n"}}}');
  assert.equal(event?.sequence, 3);
  assert.equal(event?.kind, "output");
  assert.deepEqual(event?.data, { output: { text: "42\n" } });
});

test("parseSessionChunk defaults an unknown kind to log", () => {
  assert.equal(parseSessionChunk('data: {"sequence":1}')?.kind, "log");
});
