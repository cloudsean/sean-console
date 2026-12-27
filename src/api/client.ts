/**
 * One typed client for the three services the console reads.
 *
 * Two rules: every request carries the tenant and, when known, the bearer token;
 * and a failure is returned as a value, never thrown into render. A dashboard that
 * crashes because one service is down is worse than one that shows the failure.
 */

import type {
  AccountCheck,
  AccountsCheckList,
  LoginFlow,
  AccountState,
  AccountsList,
  Job,
  JobsPage,
  LogEvent,
  MetricsSnapshot,
  NotebookSession,
  NotebooksPage,
  ModelAlias,
  AliasesPage,
  ServingCreated,
  ServingLogs,
  ServingsPage,
  ProviderAccount,
  StoredNotebook,
} from "./types";

export interface ClientConfig {
  controlBase: string;
  telemetryBase: string;
  notebookBase: string;
  tenant: string;
  owner: string;
  token?: string;
}

/** What the console asks for: only the model is required. */
export interface NewServingInput {
  model: string;
  name?: string;
  runtime?: string;
  quantization?: string;
  revision?: string;
  gpu?: string;
  gpu_count?: number;
  ttl?: string;
  idle_timeout?: string;
  sidecar?: boolean;
}

export interface TrainNotebookOptions {
  name?: string;
  gpuCount?: number;
  minVRAM?: string;
  maxCost?: number;
  idempotencyKey?: string;
}

export interface TrainNotebookResult {
  operation_id?: string;
  idempotent?: boolean;
  job: Job;
}

export interface Result<T> {
  ok: boolean;
  data?: T;
  error?: string;
  status?: number;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const DEFAULT_CONFIG: ClientConfig = {
  controlBase: env.VITE_SEAN_CONTROL_BASE ?? "/api",
  telemetryBase: env.VITE_SEAN_TELEMETRY_BASE ?? "/telemetry",
  notebookBase: env.VITE_SEAN_NOTEBOOK_BASE ?? "/notebook",
  tenant: env.VITE_SEAN_TENANT ?? "",
  owner: env.VITE_SEAN_OWNER ?? "console-user",
  token: env.VITE_SEAN_TOKEN ?? undefined,
};

/**
 * A key the control plane accepts (8-128 characters). `randomUUID` is available in
 * every browser this console supports; the fallback keeps a strange environment from
 * turning a click into a 400.
 */
export function newIdempotencyKey(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return `console-${random}`;
  return `console-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createClient(overrides: Partial<ClientConfig> = {}): Client {
  return new Client({ ...DEFAULT_CONFIG, ...overrides });
}

export class Client {
  private readonly config: ClientConfig;

  constructor(config: ClientConfig) {
    this.config = config;
  }

  get tenant(): string {
    return this.config.tenant;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = { Accept: "application/json", ...extra };
    if (this.config.tenant) headers["X-Sean-Tenant"] = this.config.tenant;
    if (this.config.token) headers["Authorization"] = `Bearer ${this.config.token}`;
    return headers;
  }

  private async request<T>(base: string, path: string, init: RequestInit = {}): Promise<Result<T>> {
    try {
      const response = await fetch(`${base}${path}`, { ...init, headers: this.headers(init.headers as Record<string, string>) });
      if (!response.ok) {
        const body = await response.text();
        return { ok: false, status: response.status, error: body || `HTTP ${response.status}` };
      }
      if (response.status === 204) return { ok: true };
      return { ok: true, data: (await response.json()) as T };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "network error" };
    }
  }

  /** The control plane answers `{items, page}`, never a bare array. */
  async listJobs(limit = 50): Promise<Result<JobsPage>> {
    const result = await this.request<JobsPage>(this.config.controlBase, `/v1/jobs?limit=${limit}`);
    if (result.ok && result.data && !Array.isArray(result.data.items)) {
      return { ok: true, data: { items: [], page: { has_more: false } } };
    }
    return result;
  }

  async getJob(id: string): Promise<Result<Job>> {
    return this.request<Job>(this.config.controlBase, `/v1/jobs/${encodeURIComponent(id)}`);
  }

  async cancelJob(id: string): Promise<Result<Job>> {
    return this.request<Job>(this.config.controlBase, `/v1/jobs/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async metrics(): Promise<Result<MetricsSnapshot>> {
    return this.request<MetricsSnapshot>(this.config.telemetryBase, "/v1/metrics");
  }

  async listAccounts(limit = 200): Promise<Result<AccountsList>> {
    return this.request<AccountsList>(this.config.controlBase, `/v1/admin/accounts?limit=${limit}`);
  }

  createAccount(input: CreateAccountInput): Promise<Result<ProviderAccount>> {
    return this.request<ProviderAccount>(this.config.controlBase, "/v1/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  patchAccount(id: string, patch: AccountPatch): Promise<Result<ProviderAccount>> {
    return this.request<ProviderAccount>(this.config.controlBase, `/v1/admin/accounts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  /**
   * Ask the provider whether this account still works. A dead one is taken out of the
   * cluster by the control plane, so this is the button that removes a broken machine.
   */
  checkAccount(id: string): Promise<Result<AccountCheck>> {
    return this.request<AccountCheck>(
      this.config.controlBase,
      `/v1/admin/accounts/${encodeURIComponent(id)}/check`,
      { method: "POST" },
    );
  }

  checkAllAccounts(): Promise<Result<AccountsCheckList>> {
    return this.request<AccountsCheckList>(this.config.controlBase, "/v1/admin/accounts/check", {
      method: "POST",
    });
  }

  /**
   * Hand a Modal token pair to the control plane, which forwards it to the provider that
   * proves it and keeps it. The console never stores it and the control plane never
   * persists it: what comes back is the workspace the token belongs to.
   */
  installCredential(id: string, tokenId: string, tokenSecret: string): Promise<Result<AccountCheck>> {
    return this.request<AccountCheck>(
      this.config.controlBase,
      `/v1/admin/accounts/${encodeURIComponent(id)}/credential`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token_id: tokenId, token_secret: tokenSecret }),
      },
    );
  }

  /** Start Modal's own login flow: the operator approves, nobody copies a token. */
  beginLogin(): Promise<Result<{ login: LoginFlow }>> {
    return this.request<{ login: LoginFlow }>(this.config.controlBase, "/v1/admin/accounts/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
  }

  loginState(flowId: string): Promise<Result<{ login: LoginFlow }>> {
    return this.request<{ login: LoginFlow }>(
      this.config.controlBase,
      `/v1/admin/accounts/login?flow_id=${encodeURIComponent(flowId)}`,
    );
  }

  /**
   * Notebooks are two resources: the control plane owns the document, the gateway owns
   * the kernel. These call the former; `createNotebookSession` calls the latter.
   */
  listNotebooks(limit = 50): Promise<Result<NotebooksPage>> {
    return this.request<NotebooksPage>(this.config.controlBase, `/v1/notebooks?limit=${limit}`);
  }

  createNotebook(name: string, idleTimeout?: string): Promise<Result<StoredNotebook>> {
    return this.request<StoredNotebook>(this.config.controlBase, "/v1/notebooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiVersion: "sean.cloud/v1",
        kind: "Notebook",
        metadata: { name },
        spec: { session: { idle_timeout: idleTimeout ?? "", autosave: true } },
      }),
    });
  }

  /**
   * Turns the stored document into a training job. The control plane owns the
   * entrypoint and pins the revision, so the console sends only what the user chose.
   * The key makes a double click one job instead of two.
   */
  trainNotebook(id: string, options: TrainNotebookOptions = {}): Promise<Result<TrainNotebookResult>> {
    const spec: Record<string, unknown> = {};
    if (options.gpuCount || options.minVRAM) {
      spec.resources = {
        gpu: {
          ...(options.gpuCount ? { count: options.gpuCount } : {}),
          ...(options.minVRAM ? { min_vram: options.minVRAM } : {}),
        },
      };
    }
    if (options.maxCost) spec.budget = { max_cost: options.maxCost };
    return this.request<TrainNotebookResult>(this.config.controlBase, `/v1/notebooks/${encodeURIComponent(id)}/training`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": options.idempotencyKey ?? newIdempotencyKey(),
      },
      body: JSON.stringify({ metadata: { name: options.name ?? "" }, spec }),
    });
  }

  getNotebook(id: string): Promise<Result<StoredNotebook>> {
    return this.request<StoredNotebook>(this.config.controlBase, `/v1/notebooks/${encodeURIComponent(id)}`);
  }

  /**
   * Saves the document. `expectedRevision` is what turns a second editor into a 409
   * instead of a silent overwrite, so a caller that has one should always send it.
   */
  saveNotebook(id: string, document: unknown, expectedRevision?: number): Promise<Result<StoredNotebook>> {
    return this.request<StoredNotebook>(this.config.controlBase, `/v1/notebooks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document, expected_revision: expectedRevision }),
    });
  }

  touchNotebook(id: string, sessionId?: string): Promise<Result<StoredNotebook>> {
    return this.request<StoredNotebook>(this.config.controlBase, `/v1/notebooks/${encodeURIComponent(id)}/touch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId ?? "" }),
    });
  }

  closeNotebook(id: string): Promise<Result<StoredNotebook>> {
    return this.request<StoredNotebook>(this.config.controlBase, `/v1/notebooks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  /**
   * Serving: a model behind a tunnel with a lease. Only the model is required, because
   * the control plane carries the runtime's image, port and launch arguments. The answer
   * carries `url` once — it holds the provider's tunnel token, so it is never stored in
   * component state longer than it takes to show it.
   */
  listServings(limit = 50): Promise<Result<ServingsPage>> {
    return this.request<ServingsPage>(this.config.controlBase, `/v1/serve?limit=${limit}`);
  }

  createServing(input: NewServingInput): Promise<Result<ServingCreated>> {
    return this.request<ServingCreated>(this.config.controlBase, "/v1/serve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  getServing(id: string): Promise<Result<ServingCreated>> {
    return this.request<ServingCreated>(this.config.controlBase, `/v1/serve/${encodeURIComponent(id)}`);
  }

  /** Asks again for a tunnel that was lost, instead of starting a second GPU. */
  servingURL(id: string): Promise<Result<ServingCreated>> {
    return this.request<ServingCreated>(this.config.controlBase, `/v1/serve/${encodeURIComponent(id)}/url`);
  }

  servingLogs(id: string, after = 0, layer: "model" | "sidecar" = "model"): Promise<Result<ServingLogs>> {
    const query = `?after=${after}${layer === "sidecar" ? "&layer=sidecar" : ""}`;
    return this.request<ServingLogs>(
      this.config.controlBase,
      `/v1/serve/${encodeURIComponent(id)}/logs${query}`,
    );
  }

  /**
   * Says the endpoint is still in use. A client that talks to the model through its tunnel
   * never reaches the control plane, so without this the idle reaper sees an abandoned
   * model and releases the worker under it.
   */
  touchServing(id: string): Promise<Result<ServingCreated>> {
    return this.request<ServingCreated>(this.config.controlBase, `/v1/serve/${encodeURIComponent(id)}/touch`, {
      method: "POST",
    });
  }

  stopServing(id: string): Promise<Result<ServingCreated>> {
    return this.request<ServingCreated>(this.config.controlBase, `/v1/serve/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  listAliases(): Promise<Result<AliasesPage>> {
    return this.request<AliasesPage>(this.config.controlBase, "/v1/aliases");
  }

  putAlias(name: string, input: { model: string; revision?: string; quantization?: string; note?: string }): Promise<Result<ModelAlias>> {
    return this.request<ModelAlias>(this.config.controlBase, `/v1/aliases/${encodeURIComponent(name)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  deleteAlias(name: string): Promise<Result<{ deleted: string }>> {
    return this.request<{ deleted: string }>(this.config.controlBase, `/v1/aliases/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
  }

  createNotebookSession(notebookId: string): Promise<Result<NotebookSession>> {
    // The gateway takes the identity from the authenticated edge, so the owner
    // header is set here exactly once, next to the tenant.
    return this.request<NotebookSession>(this.config.notebookBase, `/v1/notebooks/${notebookId}/sessions`, {
      method: "POST",
      headers: { "X-Sean-Owner": this.config.owner },
    });
  }

  executeCell(sessionId: string, ticket: string, source: string): Promise<Result<CellResult>> {
    return this.request<CellResult>(this.config.notebookBase, `/v1/sessions/${sessionId}/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ticket}` },
      body: JSON.stringify({ source }),
    });
  }

  async interruptCell(sessionId: string, ticket: string): Promise<Result<{ status: string }>> {
    return this.request<{ status: string }>(this.config.notebookBase, `/v1/sessions/${sessionId}/interrupt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ticket}` },
      body: "{}",
    });
  }

  async restartSession(sessionId: string, ticket: string): Promise<Result<{ session_id: string; status: string }>> {
    return this.request<{ session_id: string; status: string }>(this.config.notebookBase, `/v1/sessions/${sessionId}/restart`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ticket}` },
      body: "{}",
    });
  }

  async closeSession(sessionId: string, ticket: string): Promise<Result<void>> {
    return this.request<void>(this.config.notebookBase, `/v1/sessions/${sessionId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${ticket}` },
    });
  }

  sessionEventsPath(sessionId: string): string {
    return `${this.config.notebookBase}/v1/sessions/${sessionId}/events`;
  }

  // The control plane owns a job's output now: it is the service that collects it from
  // the provider, so streaming it from anywhere else means a second copy that can drift.
  jobLogsPath(jobId: string): string {
    return `${this.config.controlBase}/v1/jobs/${encodeURIComponent(jobId)}/logs?follow=true`;
  }

  sessionHeaders(ticket: string): Record<string, string> {
    return { Authorization: `Bearer ${ticket}` };
  }

  logHeaders(): Record<string, string> {
    return this.headers();
  }
}

export interface CreateAccountInput {
  display_name: string;
  workspace_id: string;
  region?: string;
  credential_reference: string;
  allowed_gpu_classes: string[];
  max_gpu_count: number;
  priority: number;
  allocated_budget_minor: number;
  currency: string;
}

export interface AccountPatch {
  display_name?: string;
  region?: string;
  allowed_gpu_classes?: string[];
  max_gpu_count?: number;
  priority?: number;
  allocated_budget_minor?: number;
  state?: AccountState;
}

export interface CellResult {
  execution_count: number;
  status: string;
  outputs: Array<{ kind: string; name?: string; text?: string; data?: unknown; ename?: string; evalue?: string }>;
  duration_seconds: number;
  truncated: boolean;
}

export type { LogEvent };
