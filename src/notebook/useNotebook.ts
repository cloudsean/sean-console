/**
 * Binds a notebook draft to one gateway session.
 *
 * The draft lives in the browser (autosaved), the kernel lives on the other side of
 * the gateway. The hook keeps the facts apart: it never invents an output, it applies
 * what the stream and the POST response say, and it reports a broken stream instead of
 * leaving a cell spinning forever.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { CellResult, Client } from "../api/client";
import type { NotebookSession, SessionEvent } from "../api/types";
import { streamSessionEvents } from "../lib/sse";
import { classifySave, type RemoteNotebook } from "./remote.ts";
import {
  applySessionEvent,
  beginRun,
  clearOutputs,
  failRun,
  finishRun,
  insertCell,
  loadDocument,
  moveCell,
  removeCell as removeCellFrom,
  saveDocument,
  setSource as setCellSource,
  type NotebookDocument,
  type Storage,
} from "./model";

/**
 * `conflict` and `failed` are states the user must see: the first means somebody else
 * saved after this editor loaded, the second means the text is only in the browser.
 */
export type SaveState = "idle" | "saving" | "saved" | "conflict" | "failed";

export function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export interface NotebookController {
  doc: NotebookDocument;
  session: NotebookSession | null;
  running: boolean;
  connecting: boolean;
  error: string | null;
  saved: SaveState;
  /** Why the last save did not reach the server, when it did not. */
  saveError: string | null;
  edit: (cellId: string, source: string) => void;
  add: (after: string | null) => void;
  remove: (cellId: string) => void;
  move: (cellId: string, delta: number) => void;
  clear: () => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  run: (cellId: string) => Promise<void>;
  runAll: () => Promise<void>;
  interrupt: () => Promise<void>;
  restart: () => Promise<void>;
}

export function useNotebook(
  client: Client,
  notebookId: string,
  storage: Storage | null = browserStorage(),
  remote: RemoteNotebook | null = null,
): NotebookController {
  const [doc, setDoc] = useState<NotebookDocument>(() =>
    storage ? loadDocument(storage, notebookId) : loadDocument({ getItem: () => null, setItem: () => {} }, notebookId),
  );
  const [session, setSession] = useState<NotebookSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const sessionRef = useRef<NotebookSession | null>(null);
  const revisionRef = useRef<number>(0);
  const loadedRef = useRef<boolean>(false);

  useEffect(() => {
    setDoc(storage ? loadDocument(storage, notebookId) : loadDocument({ getItem: () => null, setItem: () => {} }, notebookId));
  }, [notebookId, storage]);

  useEffect(() => {
    if (!remote) {
      loadedRef.current = true;
      return;
    }
    let cancelled = false;
    void remote.load().then((result) => {
      if (cancelled) return;
      revisionRef.current = result.ok ? (result.data?.revision ?? 0) : 0;
      loadedRef.current = true;
      const stored = result.ok ? result.data?.document : null;
      if (stored) {
        setDoc(stored);
        setSaved("saved");
      }
      if (!result.ok) {
        setSaveError(result.error ?? "the stored notebook could not be read");
        setSaved("failed");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [remote]);

  useEffect(() => {
    if (!storage) return;
    if (!loadedRef.current) return;
    setSaved("saving");
    const timer = setTimeout(async () => {
      saveDocument(storage, doc);
      if (!remote) {
        setSaved("saved");
        return;
      }
      const outcome = classifySave(await remote.save(doc, revisionRef.current));
      if (outcome.kind === "saved") {
        revisionRef.current = outcome.revision;
        setSaved("saved");
        setSaveError(null);
        return;
      }
      setSaveError(outcome.message);
      setSaved(outcome.kind === "conflict" ? "conflict" : "failed");
    }, 400);
    return () => clearTimeout(timer);
  }, [doc, storage, remote]);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    void streamSessionEvents(client.sessionEventsPath(session.session_id), {
      headers: client.sessionHeaders(session.ticket),
      signal: controller.signal,
      onEvent: (event: SessionEvent) => setDoc((current) => applySessionEvent(current, event)),
      onError: (message) => setError(`the event stream stopped: ${message}`),
    });
    return () => controller.abort();
  }, [client, session]);

  const connect = useCallback(async () => {
    if (sessionRef.current) return;
    setConnecting(true);
    setError(null);
    const created = await client.createNotebookSession(notebookId);
    setConnecting(false);
    if (!created.ok || !created.data) {
      setError(created.error ?? "the gateway did not create a session");
      return;
    }
    sessionRef.current = created.data;
    setSession(created.data);
  }, [client, notebookId]);

  const run = useCallback(
    async (cellId: string) => {
      await connect();
      const active = sessionRef.current;
      if (!active) return;
      const source = doc.cells.find((cell) => cell.id === cellId)?.source ?? "";
      if (!source.trim()) {
        setError("that cell is empty");
        return;
      }
      setError(null);
      setDoc((current) => beginRun(current, cellId));
      const executed: Awaited<ReturnType<Client["executeCell"]>> = await client.executeCell(active.session_id, active.ticket, source);
      if (!executed.ok || !executed.data) {
        setDoc((current) => failRun(current, cellId, executed.error ?? "the cell did not run"));
        return;
      }
      const result: CellResult = executed.data;
      setDoc((current) => finishRun(current, cellId, { ...result, outputs: result.outputs }));
    },
    [client, connect, doc],
  );

  const runAll = useCallback(async () => {
    const order = doc.cells.filter((cell) => cell.source.trim().length > 0).map((cell) => cell.id);
    for (const id of order) {
      await run(id);
    }
  }, [doc, run]);

  const interrupt = useCallback(async () => {
    const active = sessionRef.current;
    if (!active) return;
    const stopped = await client.interruptCell(active.session_id, active.ticket);
    if (!stopped.ok) setError(stopped.error ?? "interrupt failed");
  }, [client]);

  const restart = useCallback(async () => {
    const active = sessionRef.current;
    if (!active) return;
    const restarted = await client.restartSession(active.session_id, active.ticket);
    if (!restarted.ok) {
      setError(restarted.error ?? "restart failed");
      return;
    }
    setDoc((current) => applySessionEvent(current, { sequence: 0, kind: "kernel_restarted" }));
  }, [client]);

  const disconnect = useCallback(async () => {
    const active = sessionRef.current;
    if (!active) return;
    await client.closeSession(active.session_id, active.ticket);
    sessionRef.current = null;
    setSession(null);
  }, [client]);

  return {
    doc,
    session,
    connecting,
    error,
    saved,
    saveError: saveError ?? null,
    running: doc.running_cell_id !== null,
    edit: (cellId, source) => setDoc((current) => setCellSource(current, cellId, source)),
    add: (after) => setDoc((current) => insertCell(current, after)),
    remove: (cellId) => setDoc((current) => removeCellFrom(current, cellId)),
    move: (cellId, delta) => setDoc((current) => moveCell(current, cellId, delta)),
    clear: () => setDoc((current) => clearOutputs(current)),
    connect,
    disconnect,
    run,
    runAll,
    interrupt,
    restart,
  };
}
