/** The control plane's job body, as it answers on /v1/jobs. */
export type JobState =
  | "submitted"
  | "queued"
  | "preparing"
  | "starting"
  | "running"
  | "checkpointing"
  | "migrating"
  | "recovering"
  | "paused"
  | "finalizing"
  | "completed"
  | "failed"
  | "cancelled";

export interface GPURequest {
  count?: number;
  type?: string;
  min_vram?: string;
}

/** The submitted document, nested: the control plane stores the whole body as `spec`. */
export interface JobSpec {
  resources?: { gpu?: GPURequest };
  budget?: { max_cost?: number };
  datasets?: Array<{ source?: string; mount?: string }>;
  entrypoint?: { command?: string[] };
}

export interface JobDocument {
  apiVersion?: string;
  kind?: string;
  metadata?: { name?: string };
  spec?: JobSpec;
}

export interface Job {
  id: string;
  tenant_id: string;
  name: string;
  state: JobState;
  spec?: JobDocument;
  current_attempt_id?: string;
  fencing_epoch: number;
  generation: number;
  observed_generation: number;
  created_at: string;
  updated_at: string;
}

export interface JobsPage {
  items: Job[];
  page: { has_more: boolean; next_cursor?: string };
}

export const TERMINAL_STATES: JobState[] = ["completed", "failed", "cancelled"];

export const ACTIVE_STATES: JobState[] = [
  "submitted",
  "queued",
  "preparing",
  "starting",
  "running",
  "checkpointing",
  "migrating",
  "recovering",
  "paused",
  "finalizing",
];

/** One line from the telemetry gateway's log stream. */
export interface LogEvent {
  id?: string;
  tenant_id: string;
  job_id: string;
  attempt_id?: string;
  worker_id: string;
  worker_seq: number;
  sequence: number;
  level: string;
  message: string;
  fields?: Record<string, unknown>;
  occurred_at: string;
}

/** One event from a notebook session's execution stream. */
export interface SessionEvent {
  sequence: number;
  kind: string;
  data?: Record<string, unknown>;
  at?: string;
}

export interface MetricSeries {
  name: string;
  labels: Record<string, string>;
  key: string;
  count: number;
  last_value: number;
  last_at: string;
}

export interface MetricsSnapshot {
  series: MetricSeries[];
  count: number;
  refused_total: number;
  names: string[];
}

export type AccountState = "registered" | "active" | "standby" | "draining" | "unavailable" | "disabled";

/** The control plane's provider account body, verbatim. */
export interface ProviderAccount {
  id: string;
  tenant_id: string;
  provider: string;
  display_name: string;
  workspace_id: string;
  region?: string;
  credential_reference: string;
  allowed_gpu_classes: string[];
  max_gpu_count: number;
  priority: number;
  allocated_budget_minor: number;
  currency: string;
  state: AccountState;
  generation: number;
  created_at: string;
  updated_at: string;
}

export interface AccountsList {
  items: ProviderAccount[];
  count: number;
}

/**
 * An account plus the verdict of asking the provider whether its credentials still
 * work. `healthy` is what an operator acts on; `state` alone cannot say it, because an
 * account can be active and broken at the same time.
 */
export interface AccountCheck extends ProviderAccount {
  healthy: boolean;
  detail: string;
}

export interface AccountsCheckList {
  accounts: AccountCheck[];
}

/**
 * An approval in progress at the provider. The operator opens `web_url`, confirms
 * `code`, and the account is registered when the browser answers `modal.com` — the
 * token never passes through this page.
 */
export interface LoginFlow {
  flow_id: string;
  web_url: string;
  code: string;
  state: "pending" | "done" | "error" | "expired" | string;
  account_id?: string;
  workspace?: string;
  detail?: string;
}

/** What an operator may set. Provider-observed states stay provider-owned. */
export const ADMIN_STATES: AccountState[] = ["active", "standby", "draining", "disabled"];

export const GPU_CLASSES = ["T4", "L4", "L40S", "A10G", "A100-40GB", "A100-80GB", "H100", "H200", "B200"];

export interface NotebookSession {
  session_id: string;
  ticket: string;
  idle_timeout_seconds: number;
}

/** One notebook document as the control plane stores it. */
export interface StoredNotebook {
  id: string;
  tenant_id: string;
  name: string;
  state: "active" | "idle" | "closed";
  revision: number;
  owner_subject: string;
  active_session_id?: string;
  idle_timeout: string;
  document_size: number;
  document?: unknown;
  history?: { revision: number; size_bytes: number; saved_at: string }[];
  last_activity_at: string;
  created_at: string;
  updated_at: string;
}

export interface NotebooksPage {
  items: StoredNotebook[];
  page: { has_more: boolean; next_cursor?: string };
}

/** One model answering on one port until its lease runs out. */
export interface Serving {
  id: string;
  tenant_id: string;
  name: string;
  model: string;
  /** What the caller asked for: `hf:org/name` or `alias://name`. */
  source: string;
  alias?: string;
  revision?: string;
  runtime: string;
  quantization?: string;
  gpu: string;
  gpu_count: number;
  image: string;
  port: number;
  sidecar: boolean;
  sidecar_endpoint?: string;
  state: "creating" | "running" | "stopped" | "failed";
  /** The tunnel without its credential: the only address a page may show. */
  endpoint?: string;
  worker_ref?: string;
  ttl: string;
  /** How long it may go unused before the control plane releases it; "0s" is lease only. */
  idle_timeout: string;
  /** What this side has seen: a read, or an explicit touch. */
  last_activity_at?: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface ServingsPage {
  items: Serving[];
}

/** The creation answer carries the URL with its token, once. */
export interface ServingCreated {
  serving: Serving;
  url?: string;
}

export interface ServingLogs {
  lines: string[] | null;
  next_offset: number;
  eof: boolean;
}

/** A name a deployment keeps while its weights change. */
export interface ModelAlias {
  name: string;
  model: string;
  revision?: string;
  quantization?: string;
  note?: string;
  created_at: string;
  updated_at: string;
}

export interface AliasesPage {
  items: ModelAlias[];
  count: number;
}
