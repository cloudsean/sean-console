/**
 * The notebook document and the operations on it.
 *
 * Everything here is a pure function over an immutable document, so the behaviour
 * the user sees — a cell that runs, a result that lands in the right cell, an
 * interrupted run that stops being "running" — is testable without a browser, a
 * kernel or a network. Persistence is a two-function adapter over `localStorage`,
 * because the draft belongs to the browser and never to the server until the user
 * submits it as a job.
 */

import type { SessionEvent } from "../api/types";

export type CellStatus = "idle" | "running" | "ok" | "error";

export interface CellOutput {
  kind: string;
  name?: string;
  text?: string;
  data?: unknown;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export interface NotebookCell {
  id: string;
  source: string;
  outputs: CellOutput[];
  execution_count: number | null;
  status: CellStatus;
  duration_seconds: number | null;
  truncated: boolean;
  error?: string;
}

export interface NotebookDocument {
  version: 1;
  id: string;
  cells: NotebookCell[];
  running_cell_id: string | null;
  updated_at: string;
}

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_PREFIX = "sean.notebook.v1.";

export function storageKey(notebookId: string): string {
  return `${STORAGE_PREFIX}${notebookId}`;
}

export function newCellId(): string {
  const source = globalThis.crypto;
  if (source && typeof source.randomUUID === "function") {
    return `cell-${source.randomUUID().slice(0, 8)}`;
  }
  return `cell-${Math.random().toString(36).slice(2, 10)}`;
}

export function newCell(source = "", id = newCellId()): NotebookCell {
  return {
    id,
    source,
    outputs: [],
    execution_count: null,
    status: "idle",
    duration_seconds: null,
    truncated: false,
  };
}

export function emptyDocument(id: string, source = "", now = new Date().toISOString()): NotebookDocument {
  return { version: 1, id, cells: [newCell(source)], running_cell_id: null, updated_at: now };
}

function withCells(doc: NotebookDocument, cells: NotebookCell[]): NotebookDocument {
  return { ...doc, cells, updated_at: new Date().toISOString() };
}

function mapCell(doc: NotebookDocument, id: string, update: (cell: NotebookCell) => NotebookCell): NotebookDocument {
  return withCells(
    doc,
    doc.cells.map((cell) => (cell.id === id ? update(cell) : cell)),
  );
}

export function setSource(doc: NotebookDocument, id: string, source: string): NotebookDocument {
  const cell = doc.cells.find((item) => item.id === id);
  if (!cell || cell.source === source) return doc;
  return mapCell(doc, id, (current) => ({ ...current, source }));
}

/** Insert a cell after the given one, or at the end when it is unknown. */
export function insertCell(doc: NotebookDocument, after: string | null, cell = newCell()): NotebookDocument {
  const index = after === null ? doc.cells.length : doc.cells.findIndex((item) => item.id === after);
  const at = index < 0 ? doc.cells.length : index + 1;
  const cells = [...doc.cells.slice(0, at), cell, ...doc.cells.slice(at)];
  return withCells(doc, cells);
}

/** Never leave the editor without a cell: the last one is cleared instead. */
export function removeCell(doc: NotebookDocument, id: string): NotebookDocument {
  if (doc.cells.length === 1) {
    const only = doc.cells[0];
    return only ? withCells(doc, [newCell("", only.id)]) : doc;
  }
  return withCells(
    doc,
    doc.cells.filter((cell) => cell.id !== id),
  );
}

export function moveCell(doc: NotebookDocument, id: string, delta: number): NotebookDocument {
  const index = doc.cells.findIndex((cell) => cell.id === id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= doc.cells.length) return doc;
  const cells = [...doc.cells];
  const [moved] = cells.splice(index, 1);
  if (!moved) return doc;
  cells.splice(target, 0, moved);
  return withCells(doc, cells);
}

export function clearOutputs(doc: NotebookDocument): NotebookDocument {
  return withCells(
    doc,
    doc.cells.map((cell) => ({ ...cell, outputs: [], execution_count: null, duration_seconds: null, status: "idle" as CellStatus, truncated: false, error: undefined })),
  );
}

export function beginRun(doc: NotebookDocument, id: string): NotebookDocument {
  const next = mapCell(doc, id, (cell) => ({
    ...cell,
    status: "running" as CellStatus,
    outputs: [],
    execution_count: null,
    duration_seconds: null,
    truncated: false,
    error: undefined,
  }));
  return { ...next, running_cell_id: id };
}

function outputFrom(value: unknown): CellOutput | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const kind = typeof record.kind === "string" ? record.kind : "";
  if (!kind) return null;
  return {
    kind,
    name: typeof record.name === "string" ? record.name : undefined,
    text: typeof record.text === "string" ? record.text : undefined,
    data: record.data,
    ename: typeof record.ename === "string" ? record.ename : undefined,
    evalue: typeof record.evalue === "string" ? record.evalue : undefined,
    traceback: Array.isArray(record.traceback) ? record.traceback.filter((line): line is string => typeof line === "string") : undefined,
  };
}

/**
 * Fold one gateway event into the document.
 *
 * The stream is the source of truth while a cell runs: it delivers partial output
 * before the POST that started the cell returns. A cell that is not the one this
 * tab is running is left alone, so a second browser tab cannot move somebody else's
 * cursor or overwrite their outputs.
 */
export function applySessionEvent(doc: NotebookDocument, event: SessionEvent): NotebookDocument {
  const data = event.data ?? {};
  const running = doc.running_cell_id;

  switch (event.kind) {
    case "output": {
      if (!running) return doc;
      const output = outputFrom(data.output);
      if (!output) return doc;
      return mapCell(doc, running, (cell) => ({ ...cell, outputs: [...cell.outputs, output] }));
    }
    case "execution_finished": {
      const status = typeof data.status === "string" ? data.status : "ok";
      const count = typeof data.execution_count === "number" ? data.execution_count : null;
      const duration = typeof data.duration_seconds === "number" ? data.duration_seconds : null;
      const truncated = data.truncated === true;
      if (!running) return doc;
      const next = mapCell(doc, running, (cell) => ({
        ...cell,
        status: status === "ok" ? ("ok" as CellStatus) : ("error" as CellStatus),
        execution_count: count,
        duration_seconds: duration,
        truncated,
      }));
      return { ...next, running_cell_id: null };
    }
    case "execution_failed": {
      if (!running) return doc;
      const message = typeof data.error === "string" ? data.error : "the kernel did not answer";
      const next = mapCell(doc, running, (cell) => ({ ...cell, status: "error" as CellStatus, error: message }));
      return { ...next, running_cell_id: null };
    }
    case "interrupt_requested": {
      if (!running) return doc;
      const next = mapCell(doc, running, (cell) => (cell.status === "running" ? { ...cell, error: "interrupted" } : cell));
      return { ...next, running_cell_id: null };
    }
    case "kernel_restarted": {
      return {
        ...withCells(
          doc,
          doc.cells.map((cell) => ({ ...cell, status: "idle" as CellStatus, execution_count: null, duration_seconds: null })),
        ),
        running_cell_id: null,
      };
    }
    default:
      return doc;
  }
}

/**
 * Record the answer to the POST that ran the cell.
 *
 * Normally the stream already delivered everything, so this only repairs the case
 * where the stream was down: a cell still marked running becomes finished, and an
 * empty cell receives the outputs the response carried.
 */
export function finishRun(
  doc: NotebookDocument,
  id: string,
  result: { status: string; outputs: CellOutput[]; execution_count: number; duration_seconds: number; truncated: boolean },
): NotebookDocument {
  const next = mapCell(doc, id, (cell) => {
    const repaired = cell.outputs.length === 0 && result.outputs.length > 0 ? result.outputs : cell.outputs;
    if (cell.status !== "running") return { ...cell, outputs: repaired };
    return {
      ...cell,
      outputs: repaired,
      status: result.status === "ok" ? ("ok" as CellStatus) : ("error" as CellStatus),
      execution_count: result.execution_count,
      duration_seconds: result.duration_seconds,
      truncated: result.truncated,
    };
  });
  return { ...next, running_cell_id: next.running_cell_id === id ? null : next.running_cell_id };
}

export function failRun(doc: NotebookDocument, id: string, message: string): NotebookDocument {
  const next = mapCell(doc, id, (cell) => ({ ...cell, status: "error" as CellStatus, error: message }));
  return { ...next, running_cell_id: next.running_cell_id === id ? null : next.running_cell_id };
}

function isCell(value: unknown): value is NotebookCell {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.source === "string";
}

function normaliseCell(cell: NotebookCell): NotebookCell {
  return {
    ...newCell(cell.source, cell.id),
    outputs: Array.isArray(cell.outputs) ? cell.outputs : [],
    execution_count: typeof cell.execution_count === "number" ? cell.execution_count : null,
    status: "idle",
    duration_seconds: typeof cell.duration_seconds === "number" ? cell.duration_seconds : null,
    truncated: cell.truncated === true,
  };
}

/** Load a draft, dropping anything that does not look like one. */
export function loadDocument(storage: Storage, id: string, now = new Date().toISOString()): NotebookDocument {
  const raw = storage.getItem(storageKey(id));
  if (!raw) return emptyDocument(id, "", now);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyDocument(id, "", now);
  }
  if (!parsed || typeof parsed !== "object") return emptyDocument(id, "", now);
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.cells)) return emptyDocument(id, "", now);
  const cells = record.cells.filter(isCell).map(normaliseCell).map((cell) => (cell.id ? cell : newCell(cell.source)));
  if (cells.length === 0) return emptyDocument(id, "", now);
  return { version: 1, id, cells, running_cell_id: null, updated_at: typeof record.updated_at === "string" ? record.updated_at : now };
}

export function saveDocument(storage: Storage, doc: NotebookDocument): void {
  const payload = JSON.stringify({
    version: doc.version,
    cells: doc.cells.map((cell) => ({
      id: cell.id,
      source: cell.source,
      outputs: cell.outputs,
      execution_count: cell.execution_count,
      duration_seconds: cell.duration_seconds,
      truncated: cell.truncated,
    })),
    updated_at: doc.updated_at,
  });
  storage.setItem(storageKey(doc.id), payload);
}

/** The transport a converted notebook job would carry: sources, nothing else. */
export function documentSources(doc: NotebookDocument): string[] {
  return doc.cells.map((cell) => cell.source).filter((source) => source.trim().length > 0);
}
