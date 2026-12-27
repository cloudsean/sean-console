import { useEffect, useMemo, useState } from "react";
import BarChart from "@cloudscape-design/components/bar-chart";
import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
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
  const [loading, setLoading] = useState(true);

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
      setLoading(false);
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
    <ContentLayout header={<PageHeader title="Cloud overview" subtitle="Jobs, their reconciliation lag, and the telemetry the workers report" />}>
      <SpaceBetween size="l">
        <ColumnLayout columns={4} variant="text-grid">
          <MetricCard label="Jobs" value={jobs.length} hint={`${active} active · ${terminal} terminal`} />
          <MetricCard label="Wants a GPU" value={gpus} hint="active and requesting one" />
          <MetricCard label="Awaiting reconcile" value={lagging} hint="generation ahead of observed" />
          <MetricCard label="Series" value={series.length} hint="reported metric series" />
        </ColumnLayout>

        <ColumnLayout columns={2}>
          <Container header={<Header variant="h2" description="control plane truth">Jobs by state</Header>}>
            <BarChart
              series={[
                {
                  title: "Jobs",
                  type: "bar",
                  data: counts.map((entry): { x: string; y: number } => ({ x: entry.state, y: entry.count })),
                },
              ]}
              xScaleType="categorical"
              yScaleType="linear"
              height={240}
              hideLegend
              hideFilter
              ariaLabel="Jobs by state"
              xTitle="state"
              yTitle="jobs"
              empty={<EmptyState title="No jobs" hint="Submit one with `sean run job.yaml` and it appears here." />}
            />
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                description={watched ? `${watched.name} · ${watched.id}` : "telemetry gateway"}
                actions={
                  <StatusIndicator type={live ? "success" : "stopped"}>{live ? "streaming" : "idle"}</StatusIndicator>
                }
              >
                Live logs
              </Header>
            }
          >
            {logs.length === 0 ? (
              <EmptyState
                title="Nothing to stream"
                hint="The telemetry gateway streams a job's log lines here while it runs."
              />
            ) : (
              <EventList events={logs.slice(-14)} empty="Waiting for the first line" />
            )}
          </Container>
        </ColumnLayout>

        <Table
          trackBy={(item: MetricSeries) => `${item.name}-${item.key}`}
          items={series.slice(0, 12)}
          loading={loading}
          loadingText="Reading the metric series"
          header={
            <Header variant="h2" description="last reported value" counter={`(${series.length})`}>
              Telemetry series
            </Header>
          }
          columnDefinitions={[
            {
              id: "name",
              header: "Metric",
              cell: (item: MetricSeries) => <span className="sean-mono">{item.name}</span>,
            },
            {
              id: "labels",
              header: "Labels",
              cell: (item: MetricSeries) => (
                <span className="sean-mono">
                  <Box color="text-body-secondary" display="inline" fontSize="body-s">
                    {item.key}
                  </Box>
                </span>
              ),
            },
            {
              id: "samples",
              header: "Samples",
              cell: (item: MetricSeries) => <span className="sean-mono">{item.count}</span>,
            },
            {
              id: "last",
              header: "Last value",
              cell: (item: MetricSeries) => (
                <span className="sean-mono">
                  {Number.isInteger(item.last_value) ? item.last_value : item.last_value.toFixed(3)}
                </span>
              ),
            },
            {
              id: "at",
              header: "At",
              cell: (item: MetricSeries) => (
                <Box color="text-body-secondary" fontSize="body-s">
                  {clock(item.last_at)} · {relative(item.last_at)}
                </Box>
              ),
            },
          ]}
          empty={
            <EmptyState
              title="No series yet"
              hint="Workers publish metrics to the telemetry gateway, which lists them here."
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
