import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Bug, Play, Square, TerminalSquare } from "lucide-react";
import type { CellResult, Client } from "../api/client";
import type { NotebookSession, SessionEvent } from "../api/types";
import { EmptyState, PageHeader } from "../components/Shell";
import { streamSessionEvents } from "../lib/sse";

const SAMPLE = `import platform
print("kernel", platform.python_version())`;

function outputText(event: SessionEvent): string {
  const output = (event.data?.output ?? {}) as Record<string, unknown>;
  if (typeof output.text === "string") return output.text;
  if (typeof output.data === "string") return output.data;
  if (typeof output.ename === "string") return `${output.ename}: ${String(output.evalue ?? "")}`;
  if (typeof event.data?.source === "string") return event.data.source;
  return event.kind;
}

export function Notebooks({ client }: { client: Client }) {
  const [notebookId, setNotebookId] = useState("research");
  const [session, setSession] = useState<NotebookSession | null>(null);
  const [source, setSource] = useState(SAMPLE);
  const [outputs, setOutputs] = useState<SessionEvent[]>([]);
  const [result, setResult] = useState<CellResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    void streamSessionEvents(client.sessionEventsPath(session.session_id), {
      headers: client.sessionHeaders(session.ticket),
      signal: controller.signal,
      onEvent: (event) => setOutputs((current) => [...current.slice(-200), event]),
      onError: (message) => setError(message),
    });
    return () => controller.abort();
  }, [client, session]);

  async function start() {
    setError(null);
    setResult(null);
    setOutputs([]);
    const created = await client.createNotebookSession(notebookId);
    if (!created.ok || !created.data) {
      setSession(null);
      setError(created.error ?? "the gateway did not create a session");
      return;
    }
    setSession(created.data);
  }

  async function run() {
    if (!session) return;
    setBusy(true);
    setError(null);
    const executed = await client.executeCell(session.session_id, session.ticket, source);
    setBusy(false);
    if (!executed.ok || !executed.data) {
      setError(executed.error ?? "the cell did not run");
      return;
    }
    setResult(executed.data);
  }

  async function interrupt() {
    if (!session) return;
    const stopped = await client.interruptCell(session.session_id, session.ticket);
    if (!stopped.ok) setError(stopped.error ?? "interrupt failed");
  }

  return (
    <>
      <PageHeader
        title="Notebooks"
        subtitle="A cell runs against one live kernel session, not a fresh sandbox per request"
        actions={
          <span className={`pill ${session ? "pill--ok" : "pill--muted"}`}>
            {session ? `session ${session.session_id.slice(0, 12)}` : "no session"}
          </span>
        }
      />

      <div className="grid grid--wide">
        <section className="card">
          <header className="card__head">
            <span className="card__label">Cell</span>
            <TerminalSquare size={16} aria-hidden className="card__icon" />
          </header>

          <div className="row">
            <label className="field">
              <span className="muted small">notebook</span>
              <input value={notebookId} onChange={(event) => setNotebookId(event.target.value)} spellCheck={false} />
            </label>
            <div className="field field--action">
              <button type="button" className="btn" onClick={() => void start()}>
                {session ? "reconnect" : "start session"}
              </button>
            </div>
          </div>

          <textarea
            className="editor mono"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            spellCheck={false}
            rows={8}
            aria-label="Cell source"
          />

          <div className="row row--gap">
            <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={!session || busy}>
              <Play size={14} aria-hidden /> {busy ? "running" : "run cell"}
            </button>
            <button type="button" className="btn" onClick={() => void interrupt()} disabled={!session}>
              <Square size={14} aria-hidden /> interrupt
            </button>
            {result ? (
              <span className="muted small mono">
                [{result.execution_count}] {result.status} · {result.duration_seconds.toFixed(2)}s
                {result.truncated ? " · truncated" : ""}
              </span>
            ) : null}
          </div>

          {error ? (
            <p className="alert">
              <Bug size={14} aria-hidden /> {error}
            </p>
          ) : null}
        </section>

        <motion.section className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <header className="card__head">
            <span className="card__label">Output</span>
            <span className="muted small">{outputs.length} events</span>
          </header>
          {outputs.length === 0 ? (
            <EmptyState
              title="Nothing executed yet"
              hint="Start a session, then run a cell. Outputs stream from the kernel through the gateway."
            />
          ) : (
            <ol className="log">
              {outputs.map((event) => (
                <li
                  key={event.sequence}
                  className={`log__row log__row--${event.kind === "execution_failed" ? "error" : "info"}`}
                >
                  <span className="log__time">{String(event.sequence).padStart(3, "0")}</span>
                  <span className="log__kind">{event.kind}</span>
                  <span className="log__text">{outputText(event).trimEnd()}</span>
                </li>
              ))}
            </ol>
          )}
        </motion.section>
      </div>
    </>
  );
}
