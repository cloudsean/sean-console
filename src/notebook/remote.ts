/**
 * Server-side persistence for the notebook document.
 *
 * The control plane is the source of truth for a notebook; the browser copy is a
 * cache. The port is deliberately asynchronous and revision-aware, because the only
 * interesting case is two editors: a save that would overwrite a newer document has
 * to fail loudly instead of silently winning.
 *
 * Failure is a value here, like everywhere else in the console: a network error must
 * not throw into render, and a conflict must be visible to the user who just typed.
 */

import type { Result } from "../api/client";
import type { StoredNotebook } from "../api/types";
import type { NotebookDocument } from "./model.ts";
import { fromIpynb, toIpynb, type IpynbDocument } from "./ipynb.ts";

export interface LoadedNotebook {
  /** Null when the control plane has the row but no document saved yet. */
  document: NotebookDocument | null;
  revision: number;
}

export interface RemoteNotebook {
  /** Loads the stored document, or reports that it could not be read. */
  load(): Promise<Result<LoadedNotebook>>;
  /** Saves with the revision the caller loaded, so a stale write is refused. */
  save(document: NotebookDocument, expectedRevision: number): Promise<Result<{ revision: number }>>;
}

export interface NotebookSource {
  getNotebook(id: string): Promise<Result<StoredNotebook>>;
  saveNotebook(id: string, document: unknown, expectedRevision?: number): Promise<Result<StoredNotebook>>;
}

/**
 * Turns the console client into the port the hook uses.
 *
 * A notebook with no stored document yet (`document` absent, revision 0) loads as an
 * empty document rather than as an error: the control plane created the row, and the
 * first save fills it in.
 */
export function remoteNotebook(source: NotebookSource, notebookId: string): RemoteNotebook {
  return {
    async load() {
      const result = await source.getNotebook(notebookId);
      if (!result.ok || !result.data) {
        return { ok: false, status: result.status, error: result.error ?? "the notebook could not be read" };
      }
      const stored = result.data;
      if (stored.document === undefined || stored.document === null) {
        return { ok: true, data: { document: null, revision: stored.revision } };
      }
      const ipynb = stored.document as IpynbDocument;
      return { ok: true, data: { document: fromIpynb(stored.id, ipynb), revision: stored.revision } };
    },

    async save(document, expectedRevision) {
      const result = await source.saveNotebook(notebookId, toIpynb(document), expectedRevision);
      if (!result.ok || !result.data) {
        return { ok: false, status: result.status, error: result.error ?? "the notebook could not be saved" };
      }
      return { ok: true, data: { revision: result.data.revision } };
    },
  };
}

export type SaveOutcome =
  | { kind: "saved"; revision: number }
  | { kind: "conflict"; message: string }
  | { kind: "failed"; message: string };

/**
 * Classifies a save so the caller can distinguish the three things that can happen,
 * which want three different behaviours: keep going, stop and tell the user, or keep
 * the local text and retry.
 */
export function classifySave(result: Result<{ revision: number }>): SaveOutcome {
  if (result.ok) {
    return { kind: "saved", revision: result.data?.revision ?? 0 };
  }
  if (result.status === 409) {
    return {
      kind: "conflict",
      message: "another editor saved this notebook after you opened it; your text is kept here and was not written over theirs",
    };
  }
  return { kind: "failed", message: result.error ?? "the notebook could not be saved" };
}
