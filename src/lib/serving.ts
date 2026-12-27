import type { Serving } from "../api/types";

/** What the form sends. Only a model is required; everything else has a server default. */
export interface ServingDraft {
  model: string;
  name: string;
  runtime: string;
  quantization: string;
  revision: string;
  gpu: string;
  gpuCount: number;
  ttl: string;
  /** Empty asks the control plane for its default; "0" keeps the endpoint for the lease. */
  idleTimeout: string;
  sidecar: boolean;
}

export const emptyDraft: ServingDraft = {
  model: "",
  name: "",
  runtime: "vllm",
  quantization: "",
  revision: "",
  gpu: "A10G",
  gpuCount: 1,
  ttl: "1h",
  idleTimeout: "15m",
  sidecar: false,
};

/**
 * The body the control plane receives.
 *
 * Empty fields are left out rather than sent as empty strings: a runtime of "" would
 * override the server's default with nothing, and the console showing a value it did not
 * choose is worse than showing the one the server picked.
 */
export function draftToRequest(draft: ServingDraft): Record<string, unknown> {
  const body: Record<string, unknown> = { model: draft.model.trim() };
  if (draft.name.trim()) body.name = draft.name.trim();
  if (draft.runtime.trim()) body.runtime = draft.runtime.trim();
  if (draft.quantization.trim()) body.quantization = draft.quantization.trim();
  if (draft.revision.trim()) body.revision = draft.revision.trim();
  if (draft.gpu.trim()) body.gpu = draft.gpu.trim();
  if (draft.gpuCount > 0) body.gpu_count = draft.gpuCount;
  if (draft.ttl.trim()) body.ttl = draft.ttl.trim();
  if (draft.idleTimeout.trim()) body.idle_timeout = draft.idleTimeout.trim();
  if (draft.sidecar) body.sidecar = true;
  return body;
}

/** A serving is reachable when it is running and has an address to hit. */
export function reachable(serving: Serving): boolean {
  return serving.state === "running" && Boolean(serving.endpoint);
}

/** The address a page may show: the layer when there is one, the model otherwise. */
export function displayEndpoint(serving: Serving): string {
  if (serving.sidecar && serving.sidecar_endpoint) return serving.sidecar_endpoint;
  return serving.endpoint ?? "";
}

/**
 * A serving has four states; the pill knows the job ones. Mapping rather than extending the
 * pill keeps one vocabulary for what a state means: a model that has not answered yet is
 * "starting", and a stopped endpoint is not a failure.
 */
export function pillState(state: Serving["state"]): "starting" | "running" | "cancelled" | "failed" {
  switch (state) {
    case "creating":
      return "starting";
    case "running":
      return "running";
    case "stopped":
      return "cancelled";
    default:
      return "failed";
  }
}

/**
 * A model with no card is not a cheaper GPU, it is a different request: `gpu` is empty and
 * the count is zero, so the page says "cpu" rather than an empty class.
 */
export function gpuLabel(serving: Serving): string {
  if (!serving.gpu || serving.gpu_count === 0) return "cpu";
  return serving.gpu_count > 1 ? `${serving.gpu} x${serving.gpu_count}` : serving.gpu;
}

/**
 * The control plane answers in Go durations ("15m0s", "1h0m0s"), not in milliseconds:
 * `parseInt` reads "15m0s" as fifteen and the page would claim a fifteen-second window.
 */
export function durationMs(value: string): number {
  const pattern = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const part of value.matchAll(pattern)) {
    matched = true;
    const amount = Number(part[1]);
    const unit = part[2];
    total += unit === "h" ? amount * 3_600_000 : unit === "m" ? amount * 60_000 : unit === "ms" ? amount : amount * 1000;
  }
  return matched ? total : Number.NaN;
}

/** How long is left before the endpoint is released as unused, which is not the lease. */
export function idleLeft(serving: Serving, now = Date.now()): string {
  if (!serving.idle_timeout || serving.idle_timeout === "0s") return "lease only";
  const idle = durationMs(serving.idle_timeout);
  const last = Date.parse(serving.last_activity_at ?? serving.created_at);
  if (Number.isNaN(idle) || Number.isNaN(last)) return "—";
  const minutes = Math.round((last + idle - now) / 60_000);
  if (minutes <= 0) return "idle";
  if (minutes < 60) return `${minutes}m idle left`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m idle left`;
}

export function leaseLeft(serving: Serving, now = Date.now()): string {
  const expires = Date.parse(serving.expires_at);
  if (Number.isNaN(expires)) return "—";
  const minutes = Math.round((expires - now) / 60_000);
  if (minutes <= 0) return "expired";
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m left`;
}

