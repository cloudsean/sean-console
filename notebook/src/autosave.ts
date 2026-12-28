import type { Notebook } from "./document.ts";

export interface SaveRequest {
  readonly notebook: Notebook;
  readonly baseRevision: number;
}

export interface SaveResponse {
  readonly revision: number;
  readonly notebook?: Notebook;
}

/**
 * The server refused the write because someone else saved first. It carries its own
 * revision and document so the editor can rebase instead of overwriting.
 */
export class SaveConflictError extends Error {
  readonly revision: number;
  readonly notebook: Notebook | undefined;

  constructor(revision: number, notebook?: Notebook) {
    super(`revision ${revision} is ahead of the base revision`);
    this.name = "SaveConflictError";
    this.revision = revision;
    this.notebook = notebook;
  }
}

export type Transport = (request: SaveRequest) => Promise<SaveResponse>;

export type SaveResult =
  | { readonly status: "saved"; readonly revision: number }
  | { readonly status: "conflict"; readonly revision: number; readonly notebook?: Notebook };

interface Waiter {
  readonly resolve: (result: SaveResult) => void;
  readonly reject: (error: unknown) => void;
}

/**
 * Autosave with one write in flight. Edits that arrive while a save is running are
 * coalesced: the newest document is sent next, and every caller waiting on a save
 * learns the outcome of the write that carried its edits.
 */
export class Autosave {
  readonly #transport: Transport;
  #revision: number;
  #queued: Notebook | null = null;
  #waiters: Waiter[] = [];
  #inflight = false;
  #saves = 0;

  constructor(transport: Transport, revision = 1) {
    this.#transport = transport;
    this.#revision = revision;
  }

  get revision(): number {
    return this.#revision;
  }

  get saving(): boolean {
    return this.#inflight;
  }

  /** How many writes actually reached the transport, coalescing included. */
  get saves(): number {
    return this.#saves;
  }

  save(notebook: Notebook): Promise<SaveResult> {
    this.#queued = notebook;
    const result = new Promise<SaveResult>((resolve, reject) => {
      this.#waiters.push({ resolve, reject });
    });
    void this.#drain();
    return result;
  }

  async #drain(): Promise<void> {
    if (this.#inflight) {
      return;
    }
    this.#inflight = true;
    try {
      while (this.#queued !== null) {
        const notebook = this.#queued;
        this.#queued = null;
        const waiters = this.#waiters;
        this.#waiters = [];
        this.#saves += 1;

        let result: SaveResult;
        try {
          const response = await this.#transport({ notebook, baseRevision: this.#revision });
          this.#revision = response.revision;
          result = { status: "saved", revision: response.revision };
        } catch (error) {
          if (error instanceof SaveConflictError) {
            this.#revision = error.revision;
            result = { status: "conflict", revision: error.revision, notebook: error.notebook };
          } else {
            for (const waiter of waiters) {
              waiter.reject(error);
            }
            continue;
          }
        }
        for (const waiter of waiters) {
          waiter.resolve(result);
        }
      }
    } finally {
      this.#inflight = false;
    }
  }
}

/**
 * Rebase helper for a conflict: the server document wins for cells it changed, and
 * the local document keeps its own cells and order. The caller decides whether to
 * keep the local text, so this only reports what differs.
 */
export interface RebaseReport {
  readonly remoteOnly: readonly string[];
  readonly localOnly: readonly string[];
  readonly differing: readonly string[];
}

export function rebaseReport(local: Notebook, remote: Notebook): RebaseReport {
  const localById = new Map(local.cells.map((cell) => [cell.id, cell]));
  const remoteById = new Map(remote.cells.map((cell) => [cell.id, cell]));
  const remoteOnly = [...remoteById.keys()].filter((id) => !localById.has(id));
  const localOnly = [...localById.keys()].filter((id) => !remoteById.has(id));
  const differing = [...localById.entries()]
    .filter(([id, cell]) => {
      const other = remoteById.get(id);
      return other !== undefined && (other.source !== cell.source || other.kind !== cell.kind);
    })
    .map(([id]) => id);
  return { remoteOnly, localOnly, differing };
}
