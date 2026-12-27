import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Client, newIdempotencyKey } from "../../src/api/client.ts";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

const calls: Call[] = [];

function stubFetch(responder: (call: Call) => Response): void {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init };
    calls.push(call);
    return responder(call);
  }) as typeof fetch;
}

afterEach(() => {
  calls.length = 0;
});

function client(token?: string): Client {
  return new Client({
    controlBase: "http://control.test",
    telemetryBase: "http://telemetry.test",
    notebookBase: "http://gateway.test",
    tenant: "acme",
    owner: "alice",
    token,
  });
}

test("listAccounts asks for the page and sends the tenant header", async () => {
  stubFetch(() => new Response(JSON.stringify({ items: [], count: 0 }), { status: 200 }));
  const result = await client("tok").listAccounts();
  assert.equal(result.ok, true);
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts?limit=200");
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers["X-Sean-Tenant"], "acme");
  assert.equal(headers.Authorization, "Bearer tok");
});

test("no token means no Authorization header", async () => {
  stubFetch(() => new Response(JSON.stringify({ items: [], count: 0 }), { status: 200 }));
  await client().listAccounts();
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, undefined);
});

test("createAccount posts the body the control plane parses", async () => {
  stubFetch(() => new Response(JSON.stringify({ id: "acc-1" }), { status: 201 }));
  const created = await client().createAccount({
    display_name: "Pool E",
    workspace_id: "sean-pool-e",
    credential_reference: "env:MODAL_TOKEN_ID",
    allowed_gpu_classes: ["A10G"],
    max_gpu_count: 1,
    priority: 100,
    allocated_budget_minor: 10_000,
    currency: "USD",
  });
  assert.equal(created.ok, true);
  assert.equal(calls[0]?.init?.method, "POST");
  const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
  assert.equal(body.workspace_id, "sean-pool-e");
  assert.deepEqual(body.allowed_gpu_classes, ["A10G"]);
});

test("patchAccount sends PATCH to the encoded account id", async () => {
  stubFetch(() => new Response(JSON.stringify({ id: "acc/1" }), { status: 200 }));
  const patched = await client().patchAccount("acc/1", { state: "draining" });
  assert.equal(patched.ok, true);
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts/acc%2F1");
  assert.equal(calls[0]?.init?.method, "PATCH");
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { state: "draining" });
});

test("a refused request is a value, not an exception", async () => {
  stubFetch(() => new Response("credential_reference must be a reference", { status: 400 }));
  const created = await client().createAccount({
    display_name: "Pool E",
    workspace_id: "sean-pool-e",
    credential_reference: "raw-token",
    allowed_gpu_classes: [],
    max_gpu_count: 1,
    priority: 100,
    allocated_budget_minor: 0,
    currency: "USD",
  });
  assert.equal(created.ok, false);
  assert.equal(created.status, 400);
  assert.match(created.error ?? "", /credential_reference/);
});

test("a thrown fetch becomes a failed result", async () => {
  globalThis.fetch = (async () => {
    throw new Error("connection refused");
  }) as typeof fetch;
  const result = await client().listAccounts();
  assert.equal(result.ok, false);
  assert.equal(result.error, "connection refused");
});

test("listJobs reads the {items, page} envelope, not a bare array", async () => {
  stubFetch(() =>
    new Response(JSON.stringify({ items: [{ id: "job-1", state: "running" }], page: { has_more: false } }), {
      status: 200,
    }),
  );
  const result = await client().listJobs();
  assert.equal(result.ok, true);
  assert.equal(result.data?.items.length, 1);
  assert.equal(calls[0]?.url, "http://control.test/v1/jobs?limit=50");
});

test("listJobs does not trust an envelope without items", async () => {
  stubFetch(() => new Response(JSON.stringify({ jobs: [] }), { status: 200 }));
  const result = await client().listJobs();
  assert.equal(result.ok, true);
  assert.deepEqual(result.data?.items, []);
});

test("metrics reads the telemetry gateway's series", async () => {
  stubFetch(() =>
    new Response(JSON.stringify({ series: [{ name: "sean_train_loss", key: "job=\"a\"", count: 2, last_value: 0.5 }], count: 1, refused_total: 0, names: ["sean_train_loss"] }), { status: 200 }),
  );
  const result = await client().metrics();
  assert.equal(result.ok, true);
  assert.equal(result.data?.series[0]?.name, "sean_train_loss");
  assert.equal(calls[0]?.url, "http://telemetry.test/v1/metrics");
});

test("restartSession posts to the restart route with the ticket", async () => {
  stubFetch(() => new Response(JSON.stringify({ session_id: "s1", status: "restarted" }), { status: 200 }));
  const restarted = await client().restartSession("s1", "t1");
  assert.equal(restarted.ok, true);
  assert.equal(calls[0]?.url, "http://gateway.test/v1/sessions/s1/restart");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.equal((calls[0]?.init?.headers as Record<string, string>).Authorization, "Bearer t1");
});

test("closeSession deletes the session", async () => {
  stubFetch(() => new Response(null, { status: 204 }));
  const closed = await client().closeSession("s1", "t1");
  assert.equal(closed.ok, true);
  assert.equal(calls[0]?.url, "http://gateway.test/v1/sessions/s1");
  assert.equal(calls[0]?.init?.method, "DELETE");
});

test("jobLogsPath encodes the job id", () => {
  assert.equal(client().jobLogsPath("job/1"), "http://control.test/v1/jobs/job%2F1/logs?follow=true");
});

test("notebook session creation carries the owner and execute carries the ticket", async () => {
  stubFetch((call) =>
    call.url.endsWith("/sessions")
      ? new Response(JSON.stringify({ session_id: "s1", ticket: "t1", idle_timeout_seconds: 900 }), { status: 201 })
      : new Response(JSON.stringify({ execution_count: 1, status: "ok", outputs: [], duration_seconds: 0.1, truncated: false }), { status: 200 }),
  );
  const session = await client().createNotebookSession("research");
  assert.equal(session.data?.session_id, "s1");
  const created = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(created["X-Sean-Owner"], "alice");
  assert.equal(calls[0]?.url, "http://gateway.test/v1/notebooks/research/sessions");

  const executed = await client().executeCell("s1", "t1", "print(1)");
  assert.equal(executed.ok, true);
  const executedHeaders = calls[1]?.init?.headers as Record<string, string>;
  assert.equal(executedHeaders.Authorization, "Bearer t1");
  assert.equal(calls[1]?.url, "http://gateway.test/v1/sessions/s1/execute");
});

test("trainNotebook sends the link to the training endpoint with an idempotency key", async () => {
  stubFetch(() => new Response(JSON.stringify({
    operation_id: "op-1",
    job: { id: "job-1", name: "research", state: "submitted" },
  }), { status: 202 }));
  const result = await client("tok").trainNotebook("nb-1", { name: "research", gpuCount: 1, minVRAM: "24Gi", maxCost: 20 });
  assert.equal(result.ok, true);
  assert.equal(result.data?.job.id, "job-1");
  assert.equal(calls[0]?.url, "http://control.test/v1/notebooks/nb-1/training");
  assert.equal(calls[0]?.init?.method, "POST");
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.match(headers["Idempotency-Key"] ?? "", /^console-/);
  const body = JSON.parse(String(calls[0]?.init?.body));
  assert.equal(body.metadata.name, "research");
  assert.deepEqual(body.spec.resources.gpu, { count: 1, min_vram: "24Gi" });
  assert.deepEqual(body.spec.budget, { max_cost: 20 });
});

test("trainNotebook sends only what the user chose", async () => {
  stubFetch(() => new Response(JSON.stringify({ job: { id: "job-2", state: "submitted" } }), { status: 202 }));
  await client().trainNotebook("nb-1");
  const body = JSON.parse(String(calls[0]?.init?.body));
  assert.deepEqual(body.spec, {});
});

test("trainNotebook reuses a caller-supplied key so a retry is one job", async () => {
  stubFetch(() => new Response(JSON.stringify({ job: { id: "job-3", state: "submitted" }, idempotent: true }), { status: 202 }));
  const result = await client().trainNotebook("nb-1", { idempotencyKey: "fixed-key-123" });
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers["Idempotency-Key"], "fixed-key-123");
  assert.equal(result.data?.idempotent, true);
});

test("trainNotebook reports a refusal as a value, not a throw", async () => {
  stubFetch(() => new Response("{\"error\":{\"code\":\"INVALID_ARGUMENT\"}}", { status: 400 }));
  const result = await client().trainNotebook("nb-1");
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.match(result.error ?? "", /INVALID_ARGUMENT/);
});

test("an idempotency key fits what the control plane accepts", () => {
  const key = newIdempotencyKey();
  assert.equal(key.length >= 8 && key.length <= 128, true);
  assert.notEqual(key, newIdempotencyKey());
});

test("checkAccount asks the control plane to verify one account", async () => {
  stubFetch(() =>
    new Response(JSON.stringify({ id: "acc-1", state: "unavailable", healthy: false, detail: "refused" }), {
      status: 200,
    }),
  );
  const result = await client("tok").checkAccount("acc-1");
  assert.equal(result.ok, true);
  assert.equal(result.data?.healthy, false);
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts/acc-1/check");
  assert.equal(calls[0]?.init?.method, "POST");
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers["X-Sean-Tenant"], "acme");
});

test("checkAllAccounts posts once for the whole cluster", async () => {
  stubFetch(() => new Response(JSON.stringify({ accounts: [] }), { status: 200 }));
  const result = await client("tok").checkAllAccounts();
  assert.equal(result.ok, true);
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts/check");
  assert.equal(calls[0]?.init?.method, "POST");
});

test("installCredential posts the token once and returns the workspace", async () => {
  stubFetch(() =>
    new Response(JSON.stringify({ id: "acc-1", state: "active", healthy: true, detail: "sean112345" }), {
      status: 200,
    }),
  );
  const result = await client("tok").installCredential("acc-1", "ak-new", "as-new");
  assert.equal(result.ok, true);
  assert.equal(result.data?.healthy, true);
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts/acc-1/credential");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { token_id: "ak-new", token_secret: "as-new" });
});

test("beginLogin and loginState poll the same flow", async () => {
  stubFetch((call) => {
    const flow =
      call.url.includes("flow_id")
        ? { login: { flow_id: "flow-1", state: "done", workspace: "sean112345", web_url: "", code: "" } }
        : { login: { flow_id: "flow-1", state: "pending", web_url: "https://modal.com/token-flow/flow-1", code: "ABC-123" } };
    return new Response(JSON.stringify(flow), { status: 200 });
  });
  const started = await client("tok").beginLogin();
  assert.equal(started.data?.login.state, "pending");
  assert.equal(calls[0]?.url, "http://control.test/v1/admin/accounts/login");

  const polled = await client("tok").loginState("flow-1");
  assert.equal(polled.data?.login.state, "done");
  assert.equal(calls[1]?.url, "http://control.test/v1/admin/accounts/login?flow_id=flow-1");
});

test("createServing posts what the form chose and keeps the url out of the body", async () => {
  stubFetch(
    () =>
      new Response(
        JSON.stringify({
          serving: { id: "srv-1", state: "running", model: "Qwen/Qwen2.5-0.5B-Instruct" },
          url: "https://sb-1.tunnel.invalid:8000/?__modal_tunnel=tok",
        }),
        { status: 201 },
      ),
  );
  const result = await client("tok").createServing({ model: "alias://qwen-prod", quantization: "fp8", sidecar: true });
  assert.equal(result.ok, true);
  assert.equal(calls[0]?.init?.method, "POST");
  assert.equal(calls[0]?.url, "http://control.test/v1/serve");
  const body = JSON.parse(String(calls[0]?.init?.body));
  assert.deepEqual(body, { model: "alias://qwen-prod", quantization: "fp8", sidecar: true });
  assert.equal(result.data?.url?.includes("__modal_tunnel="), true);
});

test("servingLogs asks for the layer the operator is looking at", async () => {
  stubFetch(() => new Response(JSON.stringify({ lines: [], next_offset: 5, eof: false }), { status: 200 }));
  const result = await client().servingLogs("srv-1", 12, "sidecar");
  assert.equal(result.ok, true);
  assert.equal(calls[0]?.url, "http://control.test/v1/serve/srv-1/logs?after=12&layer=sidecar");
});

test("putAlias is a PUT to the name, so defining one twice moves it", async () => {
  stubFetch(() => new Response(JSON.stringify({ name: "qwen-prod", model: "org/model" }), { status: 200 }));
  const result = await client("tok").putAlias("qwen-prod", { model: "org/model", quantization: "awq" });
  assert.equal(result.ok, true);
  assert.equal(calls[0]?.init?.method, "PUT");
  assert.equal(calls[0]?.url, "http://control.test/v1/aliases/qwen-prod");
});
