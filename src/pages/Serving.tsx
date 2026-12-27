import { useCallback, useEffect, useMemo, useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import type { Client } from "../api/client";
import type { ModelAlias, Serving as ServingModel } from "../api/types";
import { EmptyState, PageHeader } from "../components/Shell";
import { StatusPill } from "../components/StatusPill";
import { relative } from "../lib/format";
import {
  draftToRequest,
  displayEndpoint,
  emptyDraft,
  gpuLabel,
  idleLeft,
  leaseLeft,
  pillState,
  reachable,
  type ServingDraft,
} from "../lib/serving";

const RUNTIMES = ["vllm", "sglang", "tgi", "tei", "llamacpp"] as const;
const QUANTIZATIONS = ["", "awq", "gptq", "fp8", "bitsandbytes", "squeezellm"] as const;
// "cpu" is not a cheaper card: it is an endpoint with no card at all, which is what an
// embedding model or a small GGUF should be.
const GPUS = ["A10G", "A100", "H100", "cpu"] as const;

function options(values: ReadonlyArray<string>, blank: string): Array<{ label: string; value: string }> {
  return values.map((value) => ({ label: value || blank, value }));
}

export function Serving({ client }: { client: Client }) {
  const [servings, setServings] = useState<ServingModel[]>([]);
  const [aliases, setAliases] = useState<ModelAlias[]>([]);
  const [draft, setDraft] = useState<ServingDraft>(emptyDraft);
  const [selected, setSelected] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [layer, setLayer] = useState<"model" | "sidecar">("model");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [aliasForm, setAliasForm] = useState({ name: "", model: "", quantization: "" });

  const refresh = useCallback(async () => {
    const [listing, aliasListing] = await Promise.all([client.listServings(), client.listAliases()]);
    setLoading(false);
    if (listing.ok && listing.data) {
      setServings(listing.data.items ?? []);
      setSelected((current) => current ?? listing.data!.items?.[0]?.id ?? null);
    } else {
      setError(listing.error ?? "control plane did not answer");
    }
    if (aliasListing.ok && aliasListing.data) setAliases(aliasListing.data.items ?? []);
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const current = useMemo(() => servings.find((item) => item.id === selected), [servings, selected]);

  // The log view polls rather than streams: the control plane reads the sandbox's output on
  // demand, and a model that is loading prints nothing for a minute at a time.
  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    let offset = 0;
    const tick = async () => {
      const batch = await client.servingLogs(current.id, offset, layer);
      if (cancelled || !batch.ok || !batch.data) return;
      offset = batch.data.next_offset;
      if (batch.data.lines && batch.data.lines.length > 0) {
        setLogs((existing) => [...existing.slice(-400), ...(batch.data!.lines ?? [])]);
      }
    };
    setLogs([]);
    void tick();
    const timer = setInterval(tick, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [client, current, layer]);

  const start = async () => {
    setBusy(true);
    setError(null);
    const result = await client.createServing(draftToRequest(draft) as never);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "could not start the serving");
      return;
    }
    if (result.data?.url) {
      setUrl(result.data.url);
      setSelected(result.data.serving.id);
    }
    await refresh();
  };

  const stop = async (serving: ServingModel) => {
    setBusy(true);
    const result = await client.stopServing(serving.id);
    setBusy(false);
    if (!result.ok) setError(result.error ?? "could not stop the serving");
    await refresh();
  };

  // The reaper releases a worker nobody has asked for; a page polling a model that is in
  // use is asking for it, so this is what keeps it up without stopping the poll loop.
  const keepAlive = async (serving: ServingModel) => {
    const result = await client.touchServing(serving.id);
    if (!result.ok) setError(result.error ?? "could not record activity");
    await refresh();
  };

  const again = async (serving: ServingModel) => {
    const result = await client.servingURL(serving.id);
    if (result.ok && result.data?.url) setUrl(result.data.url);
    else setError(result.error ?? "this serving has no address any more");
  };

  const defineAlias = async () => {
    if (!aliasForm.name.trim() || !aliasForm.model.trim()) return;
    const result = await client.putAlias(aliasForm.name.trim(), {
      model: aliasForm.model.trim(),
      ...(aliasForm.quantization ? { quantization: aliasForm.quantization } : {}),
    });
    if (!result.ok) {
      setError(result.error ?? "could not store the alias");
      return;
    }
    setAliasForm({ name: "", model: "", quantization: "" });
    await refresh();
  };

  return (
    <ContentLayout
      header={
        <PageHeader
          title="Serving"
          subtitle="Models behind a tunnel with a lease: start one, watch it load, read both layers, stop it"
          actions={
            <Button iconName="refresh" onClick={() => void refresh()}>
              refresh
            </Button>
          }
        />
      }
    >
      <SpaceBetween size="l">
        {error ? (
          <Alert type="error" dismissible onDismiss={() => setError(null)}>
            {error}
          </Alert>
        ) : null}
        {url ? (
          <Alert
            type="success"
            header="URL (credential)"
            action={
              <CopyToClipboard
                variant="button"
                textToCopy={url}
                copySuccessText="URL copied"
                copyErrorText="URL not copied"
              />
            }
          >
            <SpaceBetween size="xs">
              <Box variant="code" display="inline">
                {url}
              </Box>
              <Box color="text-body-secondary" fontSize="body-s">
                This is the only place it is shown. Copy it now; ask for it again with “url” on the serving rather than
                starting a second GPU.
              </Box>
            </SpaceBetween>
          </Alert>
        ) : null}

        <ColumnLayout columns={2}>
          <Container header={<Header variant="h2">Start a model</Header>}>
            <Form
              actions={
                <Button variant="primary" disabled={busy || !draft.model.trim()} onClick={() => void start()}>
                  serve
                </Button>
              }
            >
              <SpaceBetween size="m">
                <FormField
                  label="Model or alias"
                  description="Serve alias://name to keep a name while its weights change."
                >
                  <Input
                    value={draft.model}
                    onChange={({ detail }) => setDraft({ ...draft, model: detail.value })}
                    placeholder="Qwen/Qwen2.5-0.5B-Instruct or alias://qwen-prod"
                  />
                </FormField>
                <ColumnLayout columns={2}>
                  <FormField label="Runtime">
                    <Select
                      selectedOption={{
                        label: draft.runtime,
                        value: draft.runtime,
                      }}
                      onChange={({ detail }) => setDraft({ ...draft, runtime: detail.selectedOption.value ?? "vllm" })}
                      options={options(RUNTIMES, "")}
                    />
                  </FormField>
                  <FormField label="Quantization">
                    <Select
                      selectedOption={{
                        label: draft.quantization || "runtime default",
                        value: draft.quantization,
                      }}
                      onChange={({ detail }) => setDraft({ ...draft, quantization: detail.selectedOption.value ?? "" })}
                      options={options(QUANTIZATIONS, "runtime default")}
                    />
                  </FormField>
                  <FormField label="GPU">
                    <Select
                      selectedOption={{ label: draft.gpu, value: draft.gpu }}
                      onChange={({ detail }) => setDraft({ ...draft, gpu: detail.selectedOption.value ?? "A10G" })}
                      options={options(GPUS, "")}
                    />
                  </FormField>
                  <FormField label="GPUs">
                    <Input
                      type="number"
                      value={String(draft.gpuCount)}
                      onChange={({ detail }) => setDraft({ ...draft, gpuCount: Number(detail.value) })}
                    />
                  </FormField>
                  <FormField label="Lease" constraintText="1h (default, 6h maximum)">
                    <Input value={draft.ttl} onChange={({ detail }) => setDraft({ ...draft, ttl: detail.value })} />
                  </FormField>
                  <FormField label="Idle timeout" constraintText="15m (default); 0 keeps it for the lease">
                    <Input
                      value={draft.idleTimeout}
                      onChange={({ detail }) => setDraft({ ...draft, idleTimeout: detail.value })}
                    />
                  </FormField>
                  <FormField label="Revision (optional)" constraintText="main">
                    <Input
                      value={draft.revision}
                      onChange={({ detail }) => setDraft({ ...draft, revision: detail.value })}
                    />
                  </FormField>
                </ColumnLayout>
                <Checkbox
                  checked={draft.sidecar}
                  onChange={({ detail }) => setDraft({ ...draft, sidecar: detail.checked })}
                >
                  Put a sidecar in front: answers <Box variant="code" display="inline">/healthz</Box> while the model
                  loads and stays the address you call
                </Checkbox>
              </SpaceBetween>
            </Form>
          </Container>

          <Container header={<Header variant="h2">Aliases</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary" fontSize="body-s">
                A name a deployment keeps while its weights change. Serve{" "}
                <Box variant="code" display="inline">alias://name</Box> and moving the alias moves the deployment.
              </Box>
              <ColumnLayout columns={2}>
                <FormField label="Name">
                  <Input
                    value={aliasForm.name}
                    onChange={({ detail }) => setAliasForm({ ...aliasForm, name: detail.value })}
                    placeholder="qwen-prod"
                  />
                </FormField>
                <FormField label="Model">
                  <Input
                    value={aliasForm.model}
                    onChange={({ detail }) => setAliasForm({ ...aliasForm, model: detail.value })}
                    placeholder="Qwen/Qwen2.5-0.5B-Instruct"
                  />
                </FormField>
                <FormField label="Quantization">
                  <Select
                    selectedOption={{ label: aliasForm.quantization || "none", value: aliasForm.quantization }}
                    onChange={({ detail }) => setAliasForm({ ...aliasForm, quantization: detail.selectedOption.value ?? "" })}
                    options={options(QUANTIZATIONS, "none")}
                  />
                </FormField>
              </ColumnLayout>
              <Button onClick={() => void defineAlias()}>save alias</Button>
              {aliases.length === 0 ? (
                <Box color="text-body-secondary">No aliases yet.</Box>
              ) : (
                <Table
                  variant="embedded"
                  trackBy="name"
                  items={aliases}
                  columnDefinitions={[
                    {
                      id: "alias",
                      header: "Alias",
                      cell: (alias: ModelAlias) => (
                        <Box variant="code" display="inline">
                          alias://{alias.name}
                        </Box>
                      ),
                    },
                    {
                      id: "model",
                      header: "Points at",
                      cell: (alias: ModelAlias) => (
                        <Box color="text-body-secondary" fontSize="body-s">
                          {alias.model}
                          {alias.revision ? ` @ ${alias.revision}` : ""}
                          {alias.quantization ? ` · ${alias.quantization}` : ""}
                        </Box>
                      ),
                    },
                  ]}
                  empty={<Box color="text-body-secondary">No aliases yet.</Box>}
                />
              )}
            </SpaceBetween>
          </Container>
        </ColumnLayout>

        <Table
          trackBy="id"
          items={servings}
          loading={loading}
          loadingText="Reading the servings"
          selectedItems={current ? [current] : []}
          selectionType="single"
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.id ?? null)}
          header={
            <Header variant="h2" counter={`(${servings.length})`} description="pick a row to read its log">
              Servings
            </Header>
          }
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              cell: (serving: ServingModel) => <Box variant="strong">{serving.name}</Box>,
            },
            {
              id: "model",
              header: "Model",
              cell: (serving: ServingModel) => (
                <span className="sean-mono">
                  {serving.source || serving.model}
                  {serving.alias ? ` → ${serving.model}` : ""}
                </span>
              ),
            },
            { id: "runtime", header: "Runtime", cell: (serving: ServingModel) => serving.runtime },
            { id: "quant", header: "Quant", cell: (serving: ServingModel) => serving.quantization || "—" },
            { id: "accelerator", header: "Accelerator", cell: (serving: ServingModel) => gpuLabel(serving) },
            {
              id: "state",
              header: "State",
              cell: (serving: ServingModel) => <StatusPill state={pillState(serving.state)} />,
            },
            { id: "lease", header: "Lease", cell: (serving: ServingModel) => leaseLeft(serving) },
            { id: "idle", header: "Idle", cell: (serving: ServingModel) => idleLeft(serving) },
            {
              id: "endpoint",
              header: "Endpoint",
              cell: (serving: ServingModel) =>
                reachable(serving) ? (
                  <span className="sean-mono">{displayEndpoint(serving)}</span>
                ) : (
                  <Box color="text-body-secondary">—</Box>
                ),
            },
            {
              id: "actions",
              header: "Actions",
              cell: (serving: ServingModel) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="inline-link"
                    iconName="refresh"
                    disabled={serving.state !== "running" || busy}
                    onClick={() => void keepAlive(serving)}
                  >
                    keep
                  </Button>
                  <Button
                    variant="inline-link"
                    iconName="stop-circle"
                    disabled={serving.state === "stopped" || busy}
                    onClick={() => void stop(serving)}
                  >
                    stop
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<EmptyState title="Nothing is serving" hint="Start a model above; only its name is required." />}
        />

        {current ? (
          <Container
            header={
              <Header
                variant="h2"
                description={`${current.gpu} × ${current.gpu_count} · port ${current.port} · updated ${relative(current.updated_at)}`}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant={layer === "model" ? "primary" : "normal"} onClick={() => setLayer("model")}>
                      model log
                    </Button>
                    <Button
                      variant={layer === "sidecar" ? "primary" : "normal"}
                      disabled={!current.sidecar}
                      onClick={() => setLayer("sidecar")}
                    >
                      sidecar log
                    </Button>
                    <Button variant="inline-link" onClick={() => void again(current)}>
                      give me the url again
                    </Button>
                  </SpaceBetween>
                }
              >
                {current.name} · {current.model}
                {current.revision ? ` @ ${current.revision}` : ""}
              </Header>
            }
          >
            {logs.length === 0 ? (
              <Box color="text-body-secondary">
                No output yet. A model that is loading prints nothing for a minute at a time; the log is what tells a
                slow load from a crash.
              </Box>
            ) : (
              <pre className="sean-code">{logs.join("\n")}</pre>
            )}
          </Container>
        ) : null}
      </SpaceBetween>
    </ContentLayout>
  );
}
