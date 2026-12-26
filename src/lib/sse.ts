/**
 * Server-Sent Events with headers.
 *
 * `EventSource` cannot send an Authorization or a tenant header, and both services
 * require one, so the stream is read from a `fetch` body and parsed here. Reconnects
 * resume from the last sequence the caller saw, which is what makes the replay
 * cursor on the server useful. Each stream gets its own parser because the two
 * services publish different event shapes.
 */

import type { LogEvent, SessionEvent } from "../api/types";

export interface StreamOptions<T> {
  headers: Record<string, string>;
  onEvent: (event: T) => void;
  onError?: (message: string) => void;
  signal: AbortSignal;
  since?: number;
  retryDelayMs?: number;
}

interface ReadOptions<T> {
  headers: Record<string, string>;
  signal: AbortSignal;
  since: number;
  retryDelayMs: number;
  parse: (chunk: string) => T | null;
  onEvent: (event: T) => void;
  onError?: (message: string) => void;
}

async function readStream<T extends { sequence: number }>(path: string, options: ReadOptions<T>): Promise<void> {
  let cursor = options.since;
  let attempt = 0;

  while (!options.signal.aborted) {
    try {
      const separator = path.includes("?") ? "&" : "?";
      const response = await fetch(`${path}${separator}since=${cursor}`, {
        headers: { Accept: "text/event-stream", ...options.headers },
        signal: options.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`stream answered ${response.status}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!options.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const event = options.parse(chunk);
          if (event) {
            cursor = Math.max(cursor, event.sequence);
            options.onEvent(event);
          }
          boundary = buffer.indexOf("\n\n");
        }
      }
      attempt = 0;
    } catch (error) {
      if (options.signal.aborted) return;
      attempt += 1;
      options.onError?.(error instanceof Error ? error.message : "stream failed");
      await new Promise((resolve) => setTimeout(resolve, Math.min(options.retryDelayMs * attempt, 5000)));
    }
  }
}

/** The data payload of one SSE frame, joined across multi-line `data:` fields. */
export function eventData(chunk: string): unknown | null {
  const data = chunk
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n")
    .trim();
  if (!data) return null;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** A telemetry log line, as the observability gateway publishes it. */
export function parseChunk(chunk: string): LogEvent | null {
  const payload = eventData(chunk);
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.sequence !== "number") return null;
  return {
    sequence: record.sequence,
    tenant_id: asString(record.tenant_id),
    job_id: asString(record.job_id),
    attempt_id: typeof record.attempt_id === "string" ? record.attempt_id : undefined,
    worker_id: asString(record.worker_id),
    worker_seq: asNumber(record.worker_seq, 0),
    level: asString(record.level) || "info",
    message: asString(record.message),
    fields: typeof record.fields === "object" && record.fields ? (record.fields as Record<string, unknown>) : undefined,
    occurred_at: asString(record.occurred_at),
  };
}

/** A notebook session event, as the gateway publishes it. */
export function parseSessionChunk(chunk: string): SessionEvent | null {
  const payload = eventData(chunk);
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.sequence !== "number") return null;
  return {
    sequence: record.sequence,
    kind: asString(record.kind) || "log",
    data: typeof record.data === "object" && record.data ? (record.data as Record<string, unknown>) : undefined,
    at: typeof record.at === "string" ? record.at : undefined,
  };
}

export function streamEvents(path: string, options: StreamOptions<LogEvent>): Promise<void> {
  return readStream(path, {
    headers: options.headers,
    signal: options.signal,
    since: options.since ?? 0,
    retryDelayMs: options.retryDelayMs ?? 1000,
    parse: parseChunk,
    onEvent: options.onEvent,
    onError: options.onError,
  });
}

export function streamSessionEvents(path: string, options: StreamOptions<SessionEvent>): Promise<void> {
  return readStream(path, {
    headers: options.headers,
    signal: options.signal,
    since: options.since ?? 0,
    retryDelayMs: options.retryDelayMs ?? 1000,
    parse: parseSessionChunk,
    onEvent: options.onEvent,
    onError: options.onError,
  });
}
