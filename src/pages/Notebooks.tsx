import { useMemo, useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { Client } from "../api/client";
import type { StoredNotebook } from "../api/types";
import { remoteNotebook } from "../notebook/remote.ts";
import { CellEditor } from "../components/CellEditor";
import { CellOutputView } from "../components/CellOutput";
import { EmptyState, PageHeader } from "../components/Shell";
import { useNotebook } from "../notebook/useNotebook";

const SAMPLE = `import platform\nprint("kernel", platform.python_version())`;

type Tone = "success" | "error" | "warning" | "in-progress" | "not-started" | "stopped";

function cellStatus(status: string): { type: Tone; text: string } {
  if (status === "running") return { type: "in-progress", text: "running…" };
  if (status === "ok") return { type: "success", text: "ok" };
  if (status === "error") return { type: "error", text: "error" };
  return { type: "not-started", text: "idle" };
}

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
  const remote = useMemo(() => (stored ? remoteNotebook(client, stored.id) : null), [client, stored]);
  const notebook = useNotebook(client, activeId, undefined, remote);
  const { doc } = notebook;

  const saved =
    notebook.saved === "saving" ? "saving…"
      : notebook.saved === "saved" ? "saved"
        : notebook.saved === "conflict" ? "conflict"
          : notebook.saved === "failed" ? "not saved"
            : "draft";

  const savedTone: Tone =
    notebook.saved === "saved" ? "success"
      : notebook.saved === "conflict" || notebook.saved === "failed" ? "warning"
        : "stopped";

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
    <ContentLayout
      header={
        <PageHeader
          title="Notebooks"
          subtitle="Cells run on one live kernel; the document is saved on the control plane"
          actions={
            <SpaceBetween direction="horizontal" size="m">
              <StatusIndicator type={notebook.session ? "success" : "stopped"}>{session}</StatusIndicator>
              <StatusIndicator type={savedTone}>
                {saved}
                {stored ? ` · r${stored.revision}` : ""}
              </StatusIndicator>
            </SpaceBetween>
          }
        />
      }
    >
      <SpaceBetween size="l">
        <Container
          header={
            <Header variant="h2" description="Shift-Enter runs the cell you are in. A session is created on the first run.">
              Kernel and document
            </Header>
          }
        >
          <SpaceBetween size="m">
            <Grid gridDefinition={[{ colspan: 5 }, { colspan: 7 }]}>
              <FormField label="notebook">
                <Input
                  value={notebookId}
                  onChange={({ detail }) => setNotebookId(detail.value)}
                  autoComplete={false}
                />
              </FormField>
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="folder-open" disabled={opening} onClick={() => void openStored()}>
                  {opening ? "opening…" : stored ? "reopen" : "open on cloud"}
                </Button>
                <Button iconName="upload" disabled={!stored || training} onClick={() => void trainOnCloud()}>
                  {training ? "submitting…" : "train"}
                </Button>
              </SpaceBetween>
            </Grid>

            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="primary"
                iconName="play"
                disabled={notebook.running || notebook.connecting}
                onClick={() => void notebook.runAll()}
              >
                run all
              </Button>
              <Button iconName="stop-circle" disabled={!notebook.session} onClick={() => void notebook.interrupt()}>
                interrupt
              </Button>
              <Button
                iconName="refresh"
                disabled={!notebook.session || notebook.running}
                onClick={() => void notebook.restart()}
              >
                restart kernel
              </Button>
              <Button iconName="delete-marker" onClick={() => notebook.clear()}>
                clear outputs
              </Button>
              <Button iconName="sign-out" disabled={!notebook.session} onClick={() => void notebook.disconnect()}>
                close session
              </Button>
            </SpaceBetween>

            {notebook.error ? <Alert type="error">{notebook.error}</Alert> : null}
            {openError ? <Alert type="error">{openError}</Alert> : null}
            {trainError ? <Alert type="error">{trainError}</Alert> : null}
            {trained ? (
              <Alert type="success" header={trained.reused ? "an existing job was reused" : "job submitted"}>
                <Box variant="code" display="inline">
                  {trained.jobId}
                </Box>{" "}
                ({trained.name}) — follow it on the Training page.
              </Alert>
            ) : null}
          </SpaceBetween>
        </Container>

        {doc.cells.length === 0 ? (
          <EmptyState title="No cells" hint="Add one to start." />
        ) : (
          <ol className="sean-cells">
            {doc.cells.map((cell, index) => {
              const status = cellStatus(cell.status);
              return (
                <li key={cell.id}>
                  <Container
                    header={
                      <Header
                        variant="h3"
                        counter={cell.execution_count === null ? "" : `[${cell.execution_count}]`}
                        actions={
                          <Button
                            variant="icon"
                            iconName="play"
                            ariaLabel={`Run cell ${index + 1} (Shift-Enter)`}
                            disabled={notebook.running}
                            onClick={() => void notebook.run(cell.id)}
                          />
                        }
                      >
                        cell {index + 1}
                      </Header>
                    }
                    footer={
                      <SpaceBetween direction="horizontal" size="xs">
                        <StatusIndicator type={status.type}>
                          {status.text}
                          {cell.status === "ok" && cell.duration_seconds !== null
                            ? ` · ${cell.duration_seconds.toFixed(2)}s`
                            : ""}
                        </StatusIndicator>
                        <Button variant="inline-icon" iconName="add-plus" ariaLabel="Add a cell below" onClick={() => notebook.add(cell.id)}>
                          below
                        </Button>
                        <Button
                          variant="inline-icon"
                          iconName="caret-up"
                          ariaLabel="Move up"
                          disabled={index === 0}
                          onClick={() => notebook.move(cell.id, -1)}
                        />
                        <Button
                          variant="inline-icon"
                          iconName="caret-down"
                          ariaLabel="Move down"
                          disabled={index === doc.cells.length - 1}
                          onClick={() => notebook.move(cell.id, 1)}
                        />
                        <Button
                          variant="inline-icon"
                          iconName="remove"
                          ariaLabel="Delete this cell"
                          onClick={() => notebook.remove(cell.id)}
                        />
                      </SpaceBetween>
                    }
                  >
                    <SpaceBetween size="s">
                      <CellEditor
                        value={cell.source}
                        onChange={(source) => notebook.edit(cell.id, source)}
                        onRun={() => void notebook.run(cell.id)}
                        label={`cell ${index + 1}`}
                      />
                      <CellOutputView outputs={cell.outputs} truncated={cell.truncated} error={cell.error} />
                    </SpaceBetween>
                  </Container>
                </li>
              );
            })}
          </ol>
        )}

        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="add-plus" onClick={() => notebook.add(null)}>
            add cell
          </Button>
          <Button
            disabled={doc.cells.length === 0}
            onClick={() => notebook.edit(doc.cells[0]?.id ?? "", SAMPLE)}
          >
            insert sample
          </Button>
        </SpaceBetween>
      </SpaceBetween>
    </ContentLayout>
  );
}
