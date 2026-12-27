import { useEffect, useMemo, useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import Grid from "@cloudscape-design/components/grid";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void client.listJobs().then((result) => {
      if (cancelled) return;
      setLoading(false);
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
    <ContentLayout
      header={
        <PageHeader
          title="Training"
          subtitle="Every job the control plane owns, its generation, and the logs its worker published"
          actions={<StatusIndicator type={live ? "success" : "stopped"}>{live ? "streaming" : "idle"}</StatusIndicator>}
        />
      }
    >
      <SpaceBetween size="l">
        {error ? (
          <Alert type="error" header="The control plane did not answer">
            {error}
          </Alert>
        ) : null}

        <Grid gridDefinition={[{ colspan: 7 }, { colspan: 5 }]}>
          <Table
            selectionType="single"
            selectedItems={current ? [current] : []}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.id ?? null)}
            trackBy="id"
            items={jobs}
            loading={loading}
            loadingText="Reading the jobs"
            stripedRows
            header={
              <Header variant="h2" counter={`(${jobs.length})`} description="pick a row to follow its log">
                Jobs
              </Header>
            }
            columnDefinitions={[
              {
                id: "job",
                header: "Job",
                cell: (job: Job) => (
                  <Box>
                    <Box variant="strong">{job.name}</Box>
                    <Box color="text-body-secondary" fontSize="body-s" className="sean-mono">
                      {job.id}
                    </Box>
                  </Box>
                ),
              },
              {
                id: "state",
                header: "State",
                width: 130,
                cell: (job: Job) => <StatusPill state={job.state} />,
              },
              {
                id: "gpu",
                header: "GPU",
                width: 120,
                cell: (job: Job) => <span className="sean-mono">{gpuOf(job)}</span>,
              },
              {
                id: "attempt",
                header: "Attempt",
                width: 150,
                cell: (job: Job) => (
                  <span className="sean-mono">
                    {job.current_attempt_id ?? "—"} · epoch {job.fencing_epoch}
                  </span>
                ),
              },
              {
                id: "reconciled",
                header: "Reconciled",
                width: 140,
                cell: (job: Job) => (
                  <span className="sean-mono">
                    {job.observed_generation} / {job.generation}
                    {job.generation > job.observed_generation ? (
                      <Box display="inline" margin={{ left: "xs" }}>
                        <StatusIndicator type="pending">queued</StatusIndicator>
                      </Box>
                    ) : null}
                  </span>
                ),
              },
              {
                id: "updated",
                header: "Updated",
                width: 120,
                cell: (job: Job) => (
                  <Box color="text-body-secondary" fontSize="body-s">
                    {relative(job.updated_at)}
                  </Box>
                ),
              },
            ]}
            empty={<EmptyState title="No jobs" hint="Submit one with `sean run job.yaml`." />}
          />

          <Container
            header={
              <Header
                variant="h2"
                description={current ? current.id : "select a job"}
                actions={<StatusIndicator type={live ? "success" : "stopped"}>{live ? "streaming" : "idle"}</StatusIndicator>}
              >
                {current ? `${current.name} · logs` : "Logs"}
              </Header>
            }
          >
            <EventList events={logs.slice(-40)} empty="Pick a job to follow its log" />
          </Container>
        </Grid>
      </SpaceBetween>
    </ContentLayout>
  );
}
