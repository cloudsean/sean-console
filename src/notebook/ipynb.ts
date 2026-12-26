/**
 * Conversion between the editor document and the `.ipynb` format.
 *
 * The control plane stores what the user saved, so the shape in storage has to be a
 * real notebook file: another tool must be able to open it, and a notebook exported
 * from Jupyter must import without losing cells. The editor's own document carries
 * things a notebook file does not (a running cell id, per-cell status), so the
 * conversion is explicit in both directions and never round-trips silently.
 */

import { newCell, type CellOutput, type CellStatus, type NotebookCell, type NotebookDocument } from "./model.ts";

export interface IpynbCell {
  cell_type: "code" | "markdown" | "raw";
  source: string | string[];
  metadata?: Record<string, unknown>;
  execution_count?: number | null;
  outputs?: IpynbOutput[];
  id?: string;
}

export interface IpynbOutput {
  output_type: string;
  name?: string;
  text?: string | string[];
  data?: Record<string, unknown>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export interface IpynbDocument {
  nbformat: 4;
  nbformat_minor: 5;
  metadata: Record<string, unknown>;
  cells: IpynbCell[];
}

/** Markdown has no execution state, so it is derived from the source, never stored. */
export function cellKind(cell: NotebookCell): "code" | "markdown" {
  return cell.source.startsWith("%%markdown") || cell.source.startsWith("# %% [markdown]") ? "markdown" : "code";
}

export function markdownBody(cell: NotebookCell): string {
  if (cell.source.startsWith("%%markdown")) {
    return cell.source.slice("%%markdown".length).replace(/^\n/, "");
  }
  return cell.source.replace(/^# %% \[markdown\]\n?/, "");
}

function asLines(value: string): string[] {
  return value.split("\n").map((line, index, all) => (index === all.length - 1 ? line : `${line}\n`));
}

function asText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join("");
  return value ?? "";
}

function toOutputs(outputs: CellOutput[]): IpynbOutput[] {
  const converted: IpynbOutput[] = [];
  for (const output of outputs) {
    switch (output.kind) {
      case "stream":
        converted.push({ output_type: "stream", name: output.name ?? "stdout", text: asLines(output.text ?? "") });
        break;
      case "execute_result":
      case "display_data":
        converted.push({
          output_type: output.kind,
          data: (output.data as Record<string, unknown>) ?? { "text/plain": output.text ?? "" },
        });
        break;
      case "error":
        converted.push({
          output_type: "error",
          ename: output.ename ?? "Error",
          evalue: output.evalue ?? "",
          traceback: output.traceback ?? [],
        });
        break;
      default:
        break;
    }
  }
  return converted;
}

function fromOutputs(cell: NotebookCell, outputs: IpynbOutput[] | undefined): CellOutput[] {
  const converted: CellOutput[] = [];
  for (const output of outputs ?? []) {
    if (output.output_type === "stream") {
      converted.push({ kind: "stream", name: output.name ?? "stdout", text: asText(output.text) });
    } else if (output.output_type === "execute_result" || output.output_type === "display_data") {
      converted.push({
        kind: output.output_type,
        data: output.data ?? {},
        text: typeof output.data?.["text/plain"] === "string" ? (output.data["text/plain"] as string) : undefined,
      });
    } else if (output.output_type === "error") {
      converted.push({
        kind: "error",
        ename: output.ename ?? "Error",
        evalue: output.evalue ?? "",
        traceback: output.traceback ?? [],
      });
    }
  }
  if (converted.length > 0 && cell.execution_count === null) {
    cell.execution_count = 1;
  }
  return converted;
}

function outputStatus(outputs: CellOutput[]): CellStatus {
  if (outputs.some((output) => output.kind === "error")) return "error";
  return outputs.length > 0 ? "ok" : "idle";
}

/** The document as a `.ipynb` file the control plane can store and Jupyter can open. */
export function toIpynb(doc: NotebookDocument, metadata: Record<string, unknown> = {}): IpynbDocument {
  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: { ...metadata, sean: { notebook_id: doc.id, updated_at: doc.updated_at } },
    cells: doc.cells.map((cell) => {
      const kind = cellKind(cell);
      const base: IpynbCell = {
        cell_type: kind,
        source: asLines(kind === "markdown" ? markdownBody(cell) : cell.source),
        metadata: {},
        id: cell.id,
      };
      if (kind === "markdown") return base;
      const outputs = toOutputs(cell.outputs);
      return {
        ...base,
        execution_count: cell.execution_count,
        outputs,
      };
    }),
  };
}

/**
 * A stored `.ipynb` as an editor document.
 *
 * Cell ids are regenerated when the file has none, and `running_cell_id` is always
 * null: a document read from storage cannot be mid-execution, and pretending
 * otherwise would leave a cell spinning forever.
 */
export function fromIpynb(
  notebookId: string,
  document: IpynbDocument,
  now = new Date().toISOString(),
): NotebookDocument {
  const cells = (document.cells ?? []).map((source) => {
    const source_ = asText(source.source);
    const code = source.cell_type === "code" ? source_ : `%%markdown\n${source_}`;
    const cell: NotebookCell = newCell(code, source.id ?? undefined);
    if (source.cell_type !== "code") {
      return { ...cell, outputs: [], execution_count: null, status: "idle" as CellStatus };
    }
    const outputs = fromOutputs(cell, source.outputs);
    return {
      ...cell,
      outputs,
      execution_count: source.execution_count ?? null,
      status: outputStatus(outputs),
    };
  });
  return {
    version: 1,
    id: notebookId,
    cells: cells.length > 0 ? cells : [newCell()],
    running_cell_id: null,
    updated_at: now,
  };
}

/** Parses a `.ipynb` payload, reporting why it is not one instead of throwing raw. */
export function parseIpynb(raw: string): { ok: true; document: IpynbDocument } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "the file is not JSON" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "the file is not a notebook document" };
  }
  const candidate = parsed as Partial<IpynbDocument>;
  if (typeof candidate.nbformat !== "number") {
    return { ok: false, error: "the notebook has no nbformat" };
  }
  if (candidate.nbformat < 3) {
    return { ok: false, error: `nbformat ${candidate.nbformat} is too old; 3 or newer is required` };
  }
  if (!Array.isArray(candidate.cells)) {
    return { ok: false, error: "the notebook has no cells array" };
  }
  return { ok: true, document: { ...(candidate as IpynbDocument), nbformat: 4, nbformat_minor: 5 } };
}
