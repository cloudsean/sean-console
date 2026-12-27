import assert from "node:assert/strict";
import { test } from "node:test";
import {
  draftToRequest,
  displayEndpoint,
  durationMs,
  emptyDraft,
  gpuLabel,
  idleLeft,
  leaseLeft,
  pillState,
  reachable,
} from "../../src/lib/serving.ts";
import type { Serving } from "../../src/api/types.ts";

function serving(overrides: Partial<Serving> = {}): Serving {
  return {
    id: "srv-1",
    tenant_id: "acme",
    name: "qwen",
    model: "Qwen/Qwen2.5-0.5B-Instruct",
    source: "hf:Qwen/Qwen2.5-0.5B-Instruct",
    runtime: "vllm",
    gpu: "A10G",
    gpu_count: 1,
    image: "vllm/vllm-openai:latest",
    port: 8000,
    sidecar: false,
    state: "running",
    endpoint: "https://sb-1.tunnel.invalid:8000/",
    ttl: "1h0m0s",
    idle_timeout: "15m0s",
    last_activity_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

test("only a model is sent when the caller chose nothing else", () => {
  const body = draftToRequest({ ...emptyDraft, model: "  org/model  " });
  assert.deepEqual(body, {
    model: "org/model",
    runtime: "vllm",
    gpu: "A10G",
    gpu_count: 1,
    ttl: "1h",
    idle_timeout: "15m",
  });
});

test("empty optional fields are left out, never sent as empty strings", () => {
  const body = draftToRequest({ ...emptyDraft, model: "org/model", quantization: "", revision: "", name: "" });
  assert.equal("quantization" in body, false);
  assert.equal("revision" in body, false);
  assert.equal("name" in body, false);
});

test("quantization, revision and the sidecar travel when they are chosen", () => {
  const body = draftToRequest({
    ...emptyDraft,
    model: "alias://qwen-prod",
    quantization: "fp8",
    revision: "v1",
    sidecar: true,
    gpuCount: 2,
    ttl: "30m",
  });
  assert.equal(body.quantization, "fp8");
  assert.equal(body.revision, "v1");
  assert.equal(body.sidecar, true);
  assert.equal(body.gpu_count, 2);
  assert.equal(body.ttl, "30m");
});

test("the address shown is the layer when there is one", () => {
  const layered = serving({ sidecar: true, sidecar_endpoint: "https://layer.invalid:8080/" });
  assert.equal(displayEndpoint(layered), "https://layer.invalid:8080/");
  assert.equal(displayEndpoint(serving()), "https://sb-1.tunnel.invalid:8000/");
});

test("a serving is reachable only when it is running and has an address", () => {
  assert.equal(reachable(serving()), true);
  assert.equal(reachable(serving({ state: "creating" })), false);
  assert.equal(reachable(serving({ state: "stopped" })), false);
  assert.equal(reachable(serving({ endpoint: "" })), false);
});

test("the lease says how long is left, and says expired when it is", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  assert.equal(leaseLeft(serving({ expires_at: "2026-01-01T12:30:00Z" }), now), "30m left");
  assert.equal(leaseLeft(serving({ expires_at: "2026-01-01T14:05:00Z" }), now), "2h 5m left");
  assert.equal(leaseLeft(serving({ expires_at: "2026-01-01T11:59:00Z" }), now), "expired");
  assert.equal(leaseLeft(serving({ expires_at: "not a date" }), now), "—");
});

test("serving states map onto the pill without inventing a new vocabulary", () => {
  assert.equal(pillState("creating"), "starting");
  assert.equal(pillState("running"), "running");
  assert.equal(pillState("stopped"), "cancelled");
  assert.equal(pillState("failed"), "failed");
});

test("an endpoint with no card is called cpu, not an empty gpu class", () => {
  assert.equal(gpuLabel(serving()), "A10G");
  assert.equal(gpuLabel(serving({ gpu: "A100", gpu_count: 2 })), "A100 x2");
  assert.equal(gpuLabel(serving({ gpu: "", gpu_count: 0 })), "cpu");
});

test("go durations are read as durations, not as a leading number", () => {
  // parseInt("15m0s") is 15, which would show a fifteen-second window as fifteen minutes.
  assert.equal(durationMs("15m0s"), 15 * 60_000);
  assert.equal(durationMs("1h0m0s"), 3_600_000);
  assert.equal(durationMs("90s"), 90_000);
  assert.equal(Number.isNaN(durationMs("soon")), true);
});

test("idle left is counted from the last touch, which is not the lease", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  assert.equal(
    idleLeft(serving({ idle_timeout: "15m0s", last_activity_at: "2026-01-01T11:55:00Z" }), now),
    "10m idle left",
  );
  assert.equal(
    idleLeft(serving({ idle_timeout: "15m0s", last_activity_at: "2026-01-01T11:40:00Z" }), now),
    "idle",
  );
  // "0s" is a caller saying the lease is the only deadline.
  assert.equal(idleLeft(serving({ idle_timeout: "0s" }), now), "lease only");
});
