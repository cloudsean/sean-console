import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, Cpu, Gauge, Layers } from "lucide-react";
import type { Client } from "../api/client";
import { demoJobs, demoLogs, demoSeries } from "../api/demo";
import type { Job, JobState, LogEvent, MetricSeries } from "../api/types";
import { ACTIVE_STATES, TERMINAL_STATES } from "../api/types";
import { EventList } from "../components/EventList";
import { MetricCard } from "../components/MetricCard";
import { EmptyState, PageHeader } from "../components/Shell";
import { clock, relative } from "../lib/format";
import { streamEvents } from "../lib/sse";

export function Overview({ client, onDemo }: { client: Client; onDemo: (source: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [series, setSeries] = useState<MetricSeries[]>([]);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void client.listJobs().then((result) => {
      if (cancelled) return;
      if (result.ok && result.data) {
        setJobs(result.data.items);
      } else {
        setJobs(demoJobs);
        onDemo("jobs");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, onDemo]);

  useEffect(() => {
    let cancelled = false;
    void client.metrics().then((result) => {
      if (cancelled) return;
      if (result.ok && result.data?.series?.length) {
        setSeries(result.data.series);
      } else {
        setSeries(demoSeries);
        onDemo("metrics");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, onDemo]);

  const watched = useMemo(() => jobs.find((job) => ACTIVE_STATES.includes(job.state)), [jobs]);

  useEffect(() => {
    if (!watched) return;
    const controller = new AbortController();
    void streamEvents(client.jobLogsPath(watched.id), {
      headers: client.logHeaders(),
      signal: controller.signal,
      onEvent: (event) => {
        setLive(true);
        setLogs((current) => [...current.slice(-120), event]);
      },
      onError: () => {
        setLive(false);
        setLogs(demoLogs);
        onDemo("logs");
      },
    });
    return () => {
      controller.abort();
      setLive(false);
    };
  }, [client, watched, onDemo]);

  const counts = useMemo(() => {
    const byState = new Map<JobState, number>();
    for (const job of jobs) byState.set(job.state, (byState.get(job.state) ?? 0) + 1);
    return [...byState.entries()].map(([state, count]) => ({ state, count })).sort((a, b) => b.count - a.count);
  }, [jobs]);

  const active = jobs.filter((job) => ACTIVE_STATES.includes(job.state)).length;
  const terminal = jobs.filter((job) => TERMINAL_STATES.includes(job.state)).length;
  const lagging = jobs.filter((job) => job.generation > job.observed_generation).length;
  const gpus = jobs.filter((job) => (job.spec?.spec?.resources?.gpu?.count ?? 0) > 0 && ACTIVE_STATES.includes(job.state)).length;

  return (
    <>
      <PageHeader title="Cloud overview" subtitle="Jobs, their reconciliation lag, and the telemetry the workers report" />
      <section className="metrics">
        <MetricCard label="Jobs" value={jobs.length} icon={Activity} hint={`${active} active · ${terminal} terminal`} delay={0} />
        <MetricCard label="Wants a GPU" value={gpus} icon={Cpu} accent="ok" hint="active and requesting one" delay={0.05} />
        <MetricCard label="Awaiting reconcile" value={lagging} icon={Gauge} accent="warn" hint="generation ahead of observed" delay={0.1} />
        <MetricCard label="Series" value={series.length} icon={Layers} accent="info" hint="reported metric series" delay={0.15} />
      </section>

      <div className="grid grid--two">
        <motion.section className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <header className="card__head">
            <span className="card__label">Jobs by state</span>
            <span className="muted small">control plane truth</span>
          </header>
          {counts.length === 0 ? (
            <EmptyState title="No jobs" hint="Submit one with `sean run job.yaml` and it appears here." />
          ) : (
            <div className="chart">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={counts} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke="#1f2937" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="state" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} interval={0} angle={-18} textAnchor="end" height={54} />
                  <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(148,163,184,0.06)" }}
                    contentStyle={{ background: "#0b1220", border: "1px solid #1f2937", borderRadius: 10, fontSize: 12 }}
                    labelStyle={{ color: "#94a3b8" }}
                  />
                  <Bar dataKey="count" fill="#5eead4" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </motion.section>

        <motion.section className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <header className="card__head">
            <span className="card__label">{watched ? `${watched.name} · live logs` : "Live logs"}</span>
            <span className={`pill ${live ? "pill--ok" : "pill--muted"}`}>{live ? "streaming" : "idle"}</span>
          </header>
          {logs.length === 0 ? (
            <EmptyState title="Nothing to stream" hint="The telemetry gateway streams a job's log lines here while it runs." />
          ) : (
            <EventList events={logs.slice(-14)} empty="Waiting for the first line" />
          )}
        </motion.section>
      </div>

      <section className="card">
        <header className="card__head">
          <span className="card__label">Telemetry series</span>
          <span className="muted small">last reported value</span>
        </header>
        {series.length === 0 ? (
          <EmptyState title="No series yet" hint="Workers publish metrics to the telemetry gateway, which lists them here." />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">Labels</th>
                <th scope="col">Samples</th>
                <th scope="col">Last value</th>
                <th scope="col">At</th>
              </tr>
            </thead>
            <tbody>
              {series.slice(0, 12).map((item) => (
                <tr key={`${item.name}-${item.key}`} className="table__row">
                  <td className="mono small">{item.name}</td>
                  <td className="mono small muted">{item.key}</td>
                  <td className="mono small">{item.count}</td>
                  <td className="mono small">{Number.isInteger(item.last_value) ? item.last_value : item.last_value.toFixed(3)}</td>
                  <td className="muted small" title={relative(item.last_at)}>{clock(item.last_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
