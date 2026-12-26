import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ListFilter, Radio } from "lucide-react";
import type { Client } from "../api/client";
import { demoJobs, demoLogs } from "../api/demo";
import type { Job, LogEvent } from "../api/types";
import { EventList } from "../components/EventList";
import { EmptyState, PageHeader } from "../components/Shell";
import { StatusPill } from "../components/StatusPill";
import { relative } from "../lib/format";
import { streamEvents } from "../lib/sse";

function gpuOf(job: Job): string {
  const gpu = job.spec?.spec?.resources?.gpu;
  if (!gpu) return "unspecified";
  if (!gpu.type) return gpu.count ? `${gpu.count}× gpu` : "cpu";
  return gpu.count && gpu.count > 1 ? `${gpu.count}× ${gpu.type}` : gpu.type;
}

export function Jobs({ client, onDemo }: { client: Client; onDemo: (source: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void client.listJobs().then((result) => {
      if (cancelled) return;
      if (result.ok && result.data) {
        setJobs(result.data.items);
        const first = result.data.items[0];
        if (first) setSelected(first.id);
        return;
      }
      setJobs(demoJobs);
      onDemo("jobs");
      setError(result.error ?? null);
      const first = demoJobs[0];
      if (first) setSelected(first.id);
    });
    return () => {
      cancelled = true;
    };
  }, [client, onDemo]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setLogs([]);
    void streamEvents(client.jobLogsPath(selected), {
      headers: client.logHeaders(),
      signal: controller.signal,
      onEvent: (event) => {
        setLive(true);
        setLogs((current) => [...current.slice(-200), event]);
      },
      onError: () => {
        setLive(false);
        onDemo("logs");
        setLogs((current) => (current.length > 0 ? current : demoLogs));
      },
    });
    return () => {
      controller.abort();
      setLive(false);
    };
  }, [client, selected, onDemo]);

  const current = useMemo(() => jobs.find((job) => job.id === selected), [jobs, selected]);

  return (
    <>
      <PageHeader
        title="Training"
        subtitle="Every job the control plane owns, its generation, and the logs its worker published"
        actions={
          <span className={`pill ${live ? "pill--ok" : "pill--muted"}`}>
            <Radio size={12} aria-hidden /> {live ? "streaming" : "idle"}
          </span>
        }
      />
      <div className="grid grid--wide">
        <section className="card card--table">
          <header className="card__head">
            <span className="card__label">Jobs</span>
            <ListFilter size={16} aria-hidden className="card__icon" />
          </header>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">State</th>
                <th scope="col">GPU</th>
                <th scope="col">Attempt</th>
                <th scope="col">Reconciled</th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr
                  key={job.id}
                  className={job.id === selected ? "table__row table__row--selected" : "table__row"}
                  onClick={() => setSelected(job.id)}
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") setSelected(job.id);
                  }}
                >
                  <td>
                    <p className="table__title">{job.name}</p>
                    <p className="muted small mono">{job.id}</p>
                  </td>
                  <td><StatusPill state={job.state} /></td>
                  <td className="mono small">{gpuOf(job)}</td>
                  <td className="mono small">
                    {job.current_attempt_id ?? "—"}
                    <span className="muted"> · epoch {job.fencing_epoch}</span>
                  </td>
                  <td className="mono small">
                    {job.observed_generation} / {job.generation}
                    {job.generation > job.observed_generation ? <span className="pill pill--warn pill--tiny">queued</span> : null}
                  </td>
                  <td className="muted small">{relative(job.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {jobs.length === 0 ? <EmptyState title="No jobs" hint="Submit one with `sean run job.yaml`." /> : null}
          {error ? <p className="alert">control plane: {error}</p> : null}
        </section>

        <motion.section className="card" layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <header className="card__head">
            <span className="card__label">{current ? `${current.name} · logs` : "Logs"}</span>
            {current ? <span className="muted small mono">{current.id}</span> : null}
          </header>
          <EventList events={logs.slice(-40)} empty="Pick a job to follow its log" />
        </motion.section>
      </div>
    </>
  );
}
