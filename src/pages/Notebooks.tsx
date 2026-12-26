import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowDown, ArrowUp, Bug, CirclePlus, Eraser, FolderOpen, Play, PlayCircle, Power, RotateCcw, Rocket, Square, Trash2 } from "lucide-react";
import type { Client } from "../api/client";
import type { StoredNotebook } from "../api/types";
import { remoteNotebook } from "../notebook/remote.ts";
import { CellEditor } from "../components/CellEditor";
import { CellOutputView } from "../components/CellOutput";
import { EmptyState, PageHeader } from "../components/Shell";
import { useNotebook } from "../notebook/useNotebook";

const SAMPLE = `import platform
print("kernel", platform.python_version())`;

export default function Notebooks({ client }: { client: Client }) {
  const [notebookId, setNotebookId] = useState("research");
  const [stored, setStored] = useState<StoredNotebook | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [training, setTraining] = useState(false);
  const [trained, setTrained] = useState<{ jobId: string; name: string; reused: boolean } | null>(null);
  const [trainError, setTrainError] = useState<string | null>(null);

  // One identity for the whole page: the control-plane notebook when one is open,
  // otherwise a local draft keyed by name. The remote port is memoised because the
  // hook loads the stored document when it changes.
  const activeId = stored?.id ?? `draft:${notebookId}`;
  const remote = useMemo(
    () => (stored ? remoteNotebook(client, stored.id) : null),
    [client, stored],
  );
  const notebook = useNotebook(client, activeId, undefined, remote);
  const { doc } = notebook;

  const saved =
    notebook.saved === "saving" ? "saving…"
      : notebook.saved === "saved" ? "saved"
        : notebook.saved === "conflict" ? "conflict"
          : notebook.saved === "failed" ? "not saved"
            : "draft";

  // A notebook is a control-plane resource: creating it gives the document a home and
  // the kernel a stable identity. A name that is already open is not an error — the
  // page opens the existing one instead of failing the click.
  const openStored = async () => {
    const name = notebookId.trim() || "research";
    setOpening(true);
    setOpenError(null);
    const created = await client.createNotebook(name);
    if (created.ok && created.data) {
      setStored(created.data);
      setOpening(false);
      return;
    }
    if (created.status === 409) {
      const listed = await client.listNotebooks(100);
      const existing = listed.ok ? listed.data?.items.find((item) => item.name === name && item.state !== "closed") : undefined;
      if (existing) {
        setStored(existing);
        setOpening(false);
        return;
      }
    }
    setOpenError(created.error ?? "the notebook could not be created");
    setOpening(false);
  };
  // The hand-off: the document stops being interactive and becomes a job that keeps
  // running after the tab closes. Only a stored notebook can be trained, because the
  // job pins the revision the control plane holds.
  const trainOnCloud = async () => {
    if (!stored) return;
    setTraining(true);
    setTrainError(null);
    const result = await client.trainNotebook(stored.id, { name: stored.name });
    if (result.ok && result.data) {
      setTrained({ jobId: result.data.job.id, name: result.data.job.name, reused: Boolean(result.data.idempotent) });
    } else {
      setTrainError(result.error ?? "the job could not be created");
    }
    setTraining(false);
  };

  const session = notebook.session ? `session ${notebook.session.session_id.slice(0, 8)}` : "no session";

  return (
    <>
      <PageHeader
        title="Notebooks"
        subtitle="Cells run on one live kernel; the document is saved on the control plane"
        actions={
          <>
            <span className={`pill ${notebook.session ? "pill--ok" : "pill--muted"}`}>{session}</span>
            <span
              className={`pill ${notebook.saved === "saved" ? "pill--ok" : notebook.saved === "conflict" || notebook.saved === "failed" ? "pill--warn" : "pill--muted"}`}
              title={notebook.saveError ?? undefined}
            >
              {saved}
              {stored ? ` · r${stored.revision}` : ""}
            </span>
          </>
        }
      />

      <section className="card notebook__bar">
        <div className="row row--gap">
          <label className="field notebook__name">
            <span className="muted small">notebook</span>
            <input
              value={notebookId}
              onChange={(event) => setNotebookId(event.target.value)}
              spellCheck={false}
            />
          </label>
          <button type="button" className="btn" onClick={() => void openStored()} disabled={opening}>
            <FolderOpen size={14} aria-hidden /> {opening ? "opening…" : stored ? "reopen" : "open on cloud"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void trainOnCloud()}
            disabled={!stored || training}
            title={stored ? "Submit a training job from this notebook" : "open the notebook on the cloud first"}
          >
            <Rocket size={14} aria-hidden /> {training ? "submitting…" : "train"}
          </button>
          <button type="button" className="btn btn--primary" onClick={() => void notebook.runAll()} disabled={notebook.running || notebook.connecting}>
            <PlayCircle size={14} aria-hidden /> run all
          </button>
          <button type="button" className="btn" onClick={() => void notebook.interrupt()} disabled={!notebook.session}>
            <Square size={14} aria-hidden /> interrupt
          </button>
          <button type="button" className="btn" onClick={() => void notebook.restart()} disabled={!notebook.session || notebook.running}>
            <RotateCcw size={14} aria-hidden /> restart kernel
          </button>
          <button type="button" className="btn" onClick={() => notebook.clear()}>
            <Eraser size={14} aria-hidden /> clear outputs
          </button>
          <button type="button" className="btn" onClick={() => void notebook.disconnect()} disabled={!notebook.session}>
            <Power size={14} aria-hidden /> close session
          </button>
        </div>
        {notebook.error ? (
          <p className="alert">
            <Bug size={14} aria-hidden /> {notebook.error}
          </p>
        ) : null}
        {openError ? (
          <p className="alert">
            <Bug size={14} aria-hidden /> {openError}
          </p>
        ) : null}
        {trainError ? (
          <p className="alert">
            <Bug size={14} aria-hidden /> {trainError}
          </p>
        ) : null}
        {trained ? (
          <p className="muted small" role="status">
            {trained.reused ? "an existing job was reused" : "job submitted"}: <span className="mono">{trained.jobId}</span>{" "}
            ({trained.name}) — follow it on the Training page.
          </p>
        ) : null}
        <p className="muted small">Shift-Enter runs the cell you are in. A session is created on the first run.</p>
      </section>

      {doc.cells.length === 0 ? (
        <EmptyState title="No cells" hint="Add one to start." />
      ) : (
        <ol className="cells">
          {doc.cells.map((cell, index) => (
            <motion.li key={cell.id} className={`cell cell--${cell.status}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className="cell__gutter">
                <button type="button" className="btn btn--tiny btn--icon" onClick={() => void notebook.run(cell.id)} disabled={notebook.running} title="Run this cell (Shift-Enter)">
                  <Play size={12} aria-hidden />
                </button>
                <span className="cell__count mono small">{cell.execution_count ?? "·"}</span>
              </div>
              <div className="cell__body">
                <CellEditor
                  value={cell.source}
                  onChange={(source) => notebook.edit(cell.id, source)}
                  onRun={() => void notebook.run(cell.id)}
                  label={`cell ${index + 1}`}
                />
                <CellOutputView outputs={cell.outputs} truncated={cell.truncated} error={cell.error} />
                <div className="cell__actions">
                  <span className="muted small">
                    {cell.status === "running" ? "running…" : cell.status === "ok" ? `ok${cell.duration_seconds !== null ? ` · ${cell.duration_seconds.toFixed(2)}s` : ""}` : cell.status === "error" ? "error" : "idle"}
                  </span>
                  <div className="row row--tight">
                    <button type="button" className="btn btn--tiny" onClick={() => notebook.add(cell.id)} title="Add a cell below">
                      <CirclePlus size={12} aria-hidden /> below
                    </button>
                    <button type="button" className="btn btn--tiny" onClick={() => notebook.move(cell.id, -1)} disabled={index === 0} title="Move up">
                      <ArrowUp size={12} aria-hidden />
                    </button>
                    <button type="button" className="btn btn--tiny" onClick={() => notebook.move(cell.id, 1)} disabled={index === doc.cells.length - 1} title="Move down">
                      <ArrowDown size={12} aria-hidden />
                    </button>
                    <button type="button" className="btn btn--tiny" onClick={() => notebook.remove(cell.id)} title="Delete this cell">
                      <Trash2 size={12} aria-hidden />
                    </button>
                  </div>
                </div>
              </div>
            </motion.li>
          ))}
        </ol>
      )}

      <div className="row row--gap">
        <button type="button" className="btn" onClick={() => notebook.add(null)}>
          <CirclePlus size={14} aria-hidden /> add cell
        </button>
        <button type="button" className="btn" onClick={() => notebook.edit(doc.cells[0]?.id ?? "", SAMPLE)} disabled={doc.cells.length === 0}>
          insert sample
        </button>
      </div>
    </>
  );
}
