import { useState } from "react";
import { motion } from "motion/react";
import { ArrowDown, ArrowUp, Bug, CirclePlus, Eraser, Play, PlayCircle, Power, RotateCcw, Square, Trash2 } from "lucide-react";
import type { Client } from "../api/client";
import { CellEditor } from "../components/CellEditor";
import { CellOutputView } from "../components/CellOutput";
import { EmptyState, PageHeader } from "../components/Shell";
import { useNotebook } from "../notebook/useNotebook";

const SAMPLE = `import platform
print("kernel", platform.python_version())`;

export default function Notebooks({ client }: { client: Client }) {
  const [notebookId, setNotebookId] = useState("research");
  const [draftId, setDraftId] = useState("research");
  const notebook = useNotebook(client, draftId);
  const { doc } = notebook;

  const saved = notebook.saved === "saving" ? "saving…" : notebook.saved === "saved" ? "saved" : "draft";
  const session = notebook.session ? `session ${notebook.session.session_id.slice(0, 8)}` : "no session";

  return (
    <>
      <PageHeader
        title="Notebooks"
        subtitle="Cells run on one live kernel; the draft is autosaved in this browser"
        actions={
          <>
            <span className={`pill ${notebook.session ? "pill--ok" : "pill--muted"}`}>{session}</span>
            <span className={`pill ${notebook.saved === "saved" ? "pill--ok" : "pill--muted"}`}>{saved}</span>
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
              onBlur={() => setDraftId(notebookId.trim() || "research")}
              spellCheck={false}
            />
          </label>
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
