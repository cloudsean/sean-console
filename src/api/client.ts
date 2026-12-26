/**
 * One typed client for the three services the console reads.
 *
 * Two rules: every request carries the tenant and, when known, the bearer token;
 * and a failure is returned as a value, never thrown into render. A dashboard that
 * crashes because one service is down is worse than one that shows the failure.
 */

import type {
  AccountState,
  AccountsList,
  Job,
  JobsPage,
  LogEvent,
  MetricsSnapshot,
  NotebookSession,
  NotebooksPage,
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

  jobLogsPath(jobId: string): string {
    return `${this.config.telemetryBase}/v1/jobs/${encodeURIComponent(jobId)}/logs/stream`;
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
