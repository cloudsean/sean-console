import { findCell, replaceCell, type Notebook, type Output } from "./document.ts";

export interface ExecutionStarted {
  readonly type: "execution_started";
  readonly cellId: string;
  readonly executionCount: number;
  readonly sequence: number;
}

export interface ExecutionOutput {
  readonly type: "output";
  readonly cellId: string;
  readonly output: Output;
  readonly sequence: number;
}

export interface ExecutionFinished {
  readonly type: "execution_finished";
  readonly cellId: string;
  readonly status: "ok" | "error";
  readonly executionCount?: number;
  readonly sequence: number;
}

export type ExecutionEvent = ExecutionStarted | ExecutionOutput | ExecutionFinished;

/** Per cell, the highest event sequence already folded into the document. */
export interface ExecutionState {
  readonly applied: Readonly<Record<string, number>>;
}

export const emptyExecutionState: ExecutionState = { applied: {} };

export interface ApplyResult {
  readonly notebook: Notebook;
  readonly state: ExecutionState;
  readonly applied: boolean;
  readonly reason?: string;
}

/**
 * Folds one gateway event into the document. Events are idempotent by sequence, so a
 * client that reconnects and replays a range that overlaps what it already saw adds
 * every output once: a reconnected kernel must not duplicate the traceback a user is
 * reading.
 */
export function applyEvent(notebook: Notebook, state: ExecutionState, event: ExecutionEvent): ApplyResult {
  const cell = findCell(notebook, event.cellId);
  if (cell === null) {
    return { notebook, state, applied: false, reason: `cell ${event.cellId} is no longer in the notebook` };
  }
  const last = state.applied[event.cellId] ?? 0;
  if (event.sequence <= last) {
    return { notebook, state, applied: false, reason: `sequence ${event.sequence} was already applied` };
  }
  const next: ExecutionState = { applied: { ...state.applied, [event.cellId]: event.sequence } };

  if (cell.kind !== "code") {
    return { notebook, state: next, applied: false, reason: `cell ${event.cellId} is not a code cell` };
  }

  switch (event.type) {
    case "execution_started":
      return {
        notebook: replaceCell(notebook, cell.id, { outputs: [], executionCount: event.executionCount }),
        state: next,
        applied: true,
      };
    case "output":
      return {
        notebook: replaceCell(notebook, cell.id, { outputs: [...cell.outputs, event.output] }),
        state: next,
        applied: true,
      };
    case "execution_finished":
      return {
        notebook: replaceCell(notebook, cell.id, {
          executionCount: event.executionCount ?? cell.executionCount,
        }),
        state: next,
        applied: true,
      };
  }
}

export interface ApplyBatch {
  readonly notebook: Notebook;
  readonly state: ExecutionState;
  readonly applied: number;
  readonly skipped: readonly string[];
}

/** Folds a replay, in the order the gateway sent it. */
export function applyEvents(
  notebook: Notebook,
  state: ExecutionState,
  events: readonly ExecutionEvent[],
): ApplyBatch {
  let document: Notebook = notebook;
  let current: ExecutionState = state;
  let applied = 0;
  const skipped: string[] = [];
  for (const event of events) {
    const result = applyEvent(document, current, event);
    document = result.notebook;
    current = result.state;
    if (result.applied) {
      applied += 1;
    } else if (result.reason !== undefined) {
      skipped.push(result.reason);
    }
  }
  return { notebook: document, state: current, applied, skipped };
}
