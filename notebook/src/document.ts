export const CELL_KINDS = ["code", "markdown", "raw"] as const;
export type CellKind = (typeof CELL_KINDS)[number];

/** A stream output: what the kernel wrote to stdout or stderr. */
export interface StreamOutput {
  readonly kind: "stream";
  readonly name: "stdout" | "stderr";
  readonly text: string;
}

/** A rich output: a mime bundle, `text/plain` always present in practice. */
export interface RichOutput {
  readonly kind: "rich";
  readonly data: Readonly<Record<string, string>>;
  readonly executionCount: number | null;
}

/** An error output: the exception the kernel raised. */
export interface ErrorOutput {
  readonly kind: "error";
  readonly name: string;
  readonly message: string;
  readonly traceback: readonly string[];
}

export type Output = StreamOutput | RichOutput | ErrorOutput;

export interface Cell {
  readonly id: string;
  readonly kind: CellKind;
  readonly source: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly outputs: readonly Output[];
  readonly executionCount: number | null;
}

export interface Notebook {
  readonly nbformat: 4;
  readonly nbformatMinor: number;
  readonly cells: readonly Cell[];
  readonly metadata: Readonly<Record<string, unknown>>;
}

export const CURRENT_NBFORMAT_MINOR = 5;

export class NotebookFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotebookFormatError";
  }
}

let idCounter = 0;

/** A fresh cell id, unique within a session even where crypto is unavailable. */
export function newCellId(): string {
  const crypto = globalThis.crypto;
  if (crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  idCounter += 1;
  return `cell-${idCounter.toString(36)}-${Date.now().toString(36)}`;
}

export function newCell(kind: CellKind, source = "", id = newCellId()): Cell {
  return { id, kind, source, metadata: {}, outputs: [], executionCount: null };
}

export function newNotebook(cells: readonly Cell[] = []): Notebook {
  return { nbformat: 4, nbformatMinor: CURRENT_NBFORMAT_MINOR, cells, metadata: {} };
}

/**
 * Parses an ipynb document. `nbformat_minor` below 5 has no cell ids, so ids are
 * assigned once here and kept for the life of the document: reordering and autosave
 * address cells by id, and a regenerated id would look like a delete plus an insert.
 */
export function parseNotebook(input: unknown): Notebook {
  const document = typeof input === "string" ? parseJson(input) : input;
  if (!isRecord(document)) {
    throw new NotebookFormatError("the notebook must be a JSON object");
  }
  if (document.nbformat !== 4) {
    throw new NotebookFormatError(`nbformat ${String(document.nbformat)} is not supported, only 4`);
  }
  const minor = typeof document.nbformat_minor === "number" ? document.nbformat_minor : 4;
  const rawCells = document.cells;
  if (!Array.isArray(rawCells)) {
    throw new NotebookFormatError("the notebook has no cells array");
  }

  const seen = new Set<string>();
  const cells: Cell[] = [];
  for (const [index, raw] of rawCells.entries()) {
    const cell = parseCell(raw, index, seen);
    cells.push(cell);
  }
  const metadata = isRecord(document.metadata) ? document.metadata : {};
  return { nbformat: 4, nbformatMinor: Math.max(minor, 4), cells, metadata };
}

function parseCell(raw: unknown, index: number, seen: Set<string>): Cell {
  if (!isRecord(raw)) {
    throw new NotebookFormatError(`cell ${index} is not an object`);
  }
  const kind = raw.cell_type;
  if (kind !== "code" && kind !== "markdown" && kind !== "raw") {
    throw new NotebookFormatError(`cell ${index} has unsupported cell_type ${String(kind)}`);
  }
  const declared = typeof raw.id === "string" && raw.id !== "" ? raw.id : `cell-${index}`;
  let id = declared;
  let suffix = 1;
  while (seen.has(id)) {
    suffix += 1;
    id = `${declared}-${suffix}`;
  }
  seen.add(id);

  const source = joinSource(raw.source);
  const metadata = isRecord(raw.metadata) ? raw.metadata : {};
  const outputs = kind === "code" ? parseOutputs(raw.outputs) : [];
  const executionCount = typeof raw.execution_count === "number" ? raw.execution_count : null;
  return { id, kind, source, metadata, outputs, executionCount };
}

function parseOutputs(raw: unknown): Output[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const outputs: Output[] = [];
  for (const entry of raw) {
    const output = parseOutput(entry);
    if (output) {
      outputs.push(output);
    }
  }
  return outputs;
}

function parseOutput(raw: unknown): Output | null {
  if (!isRecord(raw)) {
    return null;
  }
  switch (raw.output_type) {
    case "stream":
      return {
        kind: "stream",
        name: raw.name === "stderr" ? "stderr" : "stdout",
        text: joinSource(raw.text),
      };
    case "execute_result":
    case "display_data": {
      const data: Record<string, string> = {};
      if (isRecord(raw.data)) {
        for (const [mime, value] of Object.entries(raw.data)) {
          data[mime] = joinSource(value);
        }
      }
      return {
        kind: "rich",
        data,
        executionCount: typeof raw.execution_count === "number" ? raw.execution_count : null,
      };
    }
    case "error":
      return {
        kind: "error",
        name: typeof raw.ename === "string" ? raw.ename : "Error",
        message: typeof raw.evalue === "string" ? raw.evalue : "",
        traceback: Array.isArray(raw.traceback) ? raw.traceback.filter(isString) : [],
      };
    default:
      return null;
  }
}

/** Serialises the notebook back to ipynb, splitting sources into the line arrays Jupyter writes. */
export function serializeNotebook(notebook: Notebook): string {
  const cells = notebook.cells.map((cell) => {
    const base: Record<string, unknown> = {
      id: cell.id,
      cell_type: cell.kind,
      metadata: cell.metadata,
      source: splitLines(cell.source),
    };
    if (cell.kind === "code") {
      base.outputs = cell.outputs.map(serializeOutput);
      base.execution_count = cell.executionCount;
    }
    return base;
  });
  return `${JSON.stringify(
    {
      cells,
      metadata: notebook.metadata,
      nbformat: notebook.nbformat,
      nbformat_minor: Math.max(notebook.nbformatMinor, CURRENT_NBFORMAT_MINOR),
    },
    null,
    1,
  )}\n`;
}

function serializeOutput(output: Output): Record<string, unknown> {
  switch (output.kind) {
    case "stream":
      return { output_type: "stream", name: output.name, text: splitLines(output.text) };
    case "rich":
      return {
        output_type: output.executionCount === null ? "display_data" : "execute_result",
        data: output.data,
        metadata: {},
        execution_count: output.executionCount,
      };
    case "error":
      return {
        output_type: "error",
        ename: output.name,
        evalue: output.message,
        traceback: [...output.traceback],
      };
  }
}

export function replaceCell(
  notebook: Notebook,
  id: string,
  patch: Partial<Omit<Cell, "id">>,
): Notebook {
  let found = false;
  const cells = notebook.cells.map((cell) => {
    if (cell.id !== id) {
      return cell;
    }
    found = true;
    return { ...cell, ...patch, id: cell.id };
  });
  if (!found) {
    throw new NotebookFormatError(`cell ${id} is not in the notebook`);
  }
  return { ...notebook, cells };
}

export function insertCell(notebook: Notebook, index: number, cell: Cell): Notebook {
  if (index < 0 || index > notebook.cells.length) {
    throw new NotebookFormatError(`cannot insert at ${index} in a notebook of ${notebook.cells.length} cells`);
  }
  const cells = [...notebook.cells];
  cells.splice(index, 0, cell);
  return { ...notebook, cells };
}

export function removeCell(notebook: Notebook, id: string): Notebook {
  const cells = notebook.cells.filter((cell) => cell.id !== id);
  if (cells.length === notebook.cells.length) {
    throw new NotebookFormatError(`cell ${id} is not in the notebook`);
  }
  return { ...notebook, cells };
}

export function cellIndex(notebook: Notebook, id: string): number {
  return notebook.cells.findIndex((cell) => cell.id === id);
}

/** The cell of a notebook, or null when an execution event names a cell that is gone. */
export function findCell(notebook: Notebook, id: string): Cell | null {
  return notebook.cells.find((cell) => cell.id === id) ?? null;
}

export function joinSource(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && value.every(isString)) {
    return value.join("");
  }
  return "";
}

export function splitLines(source: string): string[] {
  if (source === "") {
    return [];
  }
  return source.match(/[^\n]*\n|[^\n]+/g) ?? [];
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new NotebookFormatError(`the notebook is not valid JSON: ${(error as Error).message}`);
  }
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
