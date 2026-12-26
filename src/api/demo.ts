/**
 * Demo data, used only when a service does not answer.
 *
 * The UI labels it: a dashboard showing invented numbers without saying so is how
 * a demo becomes a lie. Every object here follows the real wire shape, so turning
 * the fallback off changes the numbers and nothing else.
 */

import type { AccountsList, Job, LogEvent, MetricSeries } from "./types";

const now = Date.now();
const ago = (minutes: number): string => new Date(now - minutes * 60_000).toISOString();

export const demoJobs: Job[] = [
  {
    id: "job-8f21",
    tenant_id: "demo",
    name: "Qwen 0.5B fine-tune",
    state: "running",
    spec: { apiVersion: "sean.cloud/v1", kind: "TrainingJob", metadata: { name: "demo" }, spec: { resources: { gpu: { count: 1, type: "A100-80GB" } }, budget: { max_cost: 40 } } },
    current_attempt_id: "att-3",
    fencing_epoch: 3,
    generation: 5,
    observed_generation: 5,
    created_at: ago(180),
    updated_at: ago(0),
  },
  {
    id: "job-71aa",
    tenant_id: "demo",
    name: "ConvNeXt research",
    state: "migrating",
    spec: { apiVersion: "sean.cloud/v1", kind: "TrainingJob", metadata: { name: "demo" }, spec: { resources: { gpu: { count: 1, type: "A10G" } } } },
    current_attempt_id: "att-2",
    fencing_epoch: 2,
    generation: 4,
    observed_generation: 3,
    created_at: ago(90),
    updated_at: ago(3),
  },
  {
    id: "job-44d0",
    tenant_id: "demo",
    name: "Vision experiment",
    state: "recovering",
    spec: { apiVersion: "sean.cloud/v1", kind: "TrainingJob", metadata: { name: "demo" }, spec: { resources: { gpu: { count: 1, type: "A100-40GB" } } } },
    current_attempt_id: "att-2",
    fencing_epoch: 2,
    generation: 3,
    observed_generation: 3,
    created_at: ago(60),
    updated_at: ago(7),
  },
  {
    id: "job-2b91",
    tenant_id: "demo",
    name: "Tokenizer sweep",
    state: "queued",
    spec: { apiVersion: "sean.cloud/v1", kind: "TrainingJob", metadata: { name: "demo" }, spec: { resources: { gpu: { count: 0, type: "cpu" } } } },
    fencing_epoch: 0,
    generation: 1,
    observed_generation: 1,
    created_at: ago(11),
    updated_at: ago(11),
  },
  {
    id: "job-5c33",
    tenant_id: "demo",
    name: "Dataset preprocessing",
    state: "completed",
    spec: { apiVersion: "sean.cloud/v1", kind: "TrainingJob", metadata: { name: "demo" }, spec: { resources: { gpu: { count: 0, type: "cpu" } } } },
    fencing_epoch: 1,
    generation: 2,
    observed_generation: 2,
    created_at: ago(300),
    updated_at: ago(26),
  },
];

export const demoLogs: LogEvent[] = [
  { sequence: 1, tenant_id: "demo", job_id: "job-8f21", worker_id: "wrk-1", worker_seq: 1, level: "info", message: "resolved image sean-training-cuda121@sha256:9ad5", occurred_at: ago(9) },
  { sequence: 2, tenant_id: "demo", job_id: "job-8f21", worker_id: "wrk-1", worker_seq: 2, level: "info", message: "dataset tiny-text ready at /data (cache hit)", occurred_at: ago(8) },
  { sequence: 3, tenant_id: "demo", job_id: "job-8f21", worker_id: "wrk-1", worker_seq: 3, level: "info", message: "attempt 3 started on A100-80GB after migration", occurred_at: ago(7) },
  { sequence: 4, tenant_id: "demo", job_id: "job-8f21", worker_id: "wrk-1", worker_seq: 4, level: "warn", message: "dataloader 92% of a core, consider more workers", occurred_at: ago(4) },
  { sequence: 5, tenant_id: "demo", job_id: "job-8f21", worker_id: "wrk-1", worker_seq: 5, level: "info", message: "checkpoint 84,000 durable, digest verified", occurred_at: ago(1) },
];

export const demoAccounts: AccountsList = {
  count: 4,
  items: [
    { id: "acc-pool-a", tenant_id: "demo", provider: "modal", display_name: "Compute Pool A", workspace_id: "sean-pool-a", region: "us-east", credential_reference: "env:MODAL_TOKEN_ID", allowed_gpu_classes: ["A100-80GB", "A10G"], max_gpu_count: 4, priority: 30, allocated_budget_minor: 500_000, currency: "USD", state: "active", generation: 3, created_at: ago(4320), updated_at: ago(4) },
    { id: "acc-pool-b", tenant_id: "demo", provider: "modal", display_name: "Compute Pool B", workspace_id: "sean-pool-b", region: "us-east", credential_reference: "vault://sean/modal/b", allowed_gpu_classes: ["A10G"], max_gpu_count: 2, priority: 20, allocated_budget_minor: 1_000_000, currency: "USD", state: "active", generation: 2, created_at: ago(2880), updated_at: ago(12) },
    { id: "acc-pool-c", tenant_id: "demo", provider: "modal", display_name: "Compute Pool C", workspace_id: "sean-pool-c", region: "eu-west", credential_reference: "vault://sean/modal/c", allowed_gpu_classes: ["L40S"], max_gpu_count: 2, priority: 10, allocated_budget_minor: 500_000, currency: "USD", state: "draining", generation: 4, created_at: ago(1440), updated_at: ago(30) },
    { id: "acc-pool-d", tenant_id: "demo", provider: "modal", display_name: "Compute Pool D", workspace_id: "sean-pool-d", region: "us-west", credential_reference: "secret:modal_pool_d", allowed_gpu_classes: ["H100"], max_gpu_count: 1, priority: 5, allocated_budget_minor: 200_000, currency: "USD", state: "disabled", generation: 1, created_at: ago(720), updated_at: ago(180) },
  ],
};

export const demoSeries: MetricSeries[] = [
  { name: "sean_train_loss", labels: { job: "job-8f21", attempt: "att-3" }, key: 'job="job-8f21"', count: 412, last_value: 0.628, last_at: ago(0) },
  { name: "sean_train_tokens_per_second", labels: { job: "job-8f21" }, key: 'job="job-8f21"', count: 412, last_value: 4_820, last_at: ago(0) },
  { name: "sean_train_loss", labels: { job: "job-71aa", attempt: "att-2" }, key: 'job="job-71aa"', count: 190, last_value: 0.744, last_at: ago(3) },
];
