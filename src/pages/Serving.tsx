import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Plus, RefreshCw, Server, Square, Tag, Terminal } from "lucide-react";
import type { Client } from "../api/client";
import type { ModelAlias, Serving } from "../api/types";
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

export function Serving({ client }: { client: Client }) {
  const [servings, setServings] = useState<Serving[]>([]);
  const [aliases, setAliases] = useState<ModelAlias[]>([]);
  const [draft, setDraft] = useState<ServingDraft>(emptyDraft);
  const [selected, setSelected] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [layer, setLayer] = useState<"model" | "sidecar">("model");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aliasForm, setAliasForm] = useState({ name: "", model: "", quantization: "" });

  const refresh = useCallback(async () => {
    const [listing, aliasListing] = await Promise.all([client.listServings(), client.listAliases()]);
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

  const stop = async (serving: Serving) => {
    setBusy(true);
    const result = await client.stopServing(serving.id);
    setBusy(false);
    if (!result.ok) setError(result.error ?? "could not stop the serving");
    await refresh();
  };

  // The reaper releases a worker nobody has asked for; a page polling a model that is in
  // use is asking for it, so this is what keeps it up without stopping the poll loop.
  const keepAlive = async (serving: Serving) => {
    const result = await client.touchServing(serving.id);
    if (!result.ok) setError(result.error ?? "could not record activity");
    await refresh();
  };

  const again = async (serving: Serving) => {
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
    <>
      <PageHeader
        title="Serving"
        subtitle="Models behind a tunnel with a lease: start one, watch it load, read both layers, stop it"
        actions={
          <button type="button" className="button button--ghost" onClick={() => void refresh()}>
            <RefreshCw size={14} aria-hidden /> refresh
          </button>
        }
      />

      {error ? <p className="notice notice--bad">{error}</p> : null}
      {url ? (
        <div className="notice">
          <p>
            <strong>URL (credential):</strong> <code>{url}</code>
          </p>
          <p className="muted">
            This is the only place it is shown. Copy it now; ask for it again with
            “url” on the serving rather than starting a second GPU.
          </p>
        </div>
      ) : null}

      <div className="grid grid--two">
        <motion.section className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <h2 className="card__title">
            <Plus size={16} aria-hidden /> Start a model
          </h2>
          <label className="field">
            <span>Model or alias</span>
            <input
              value={draft.model}
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              placeholder="Qwen/Qwen2.5-0.5B-Instruct or alias://qwen-prod"
            />
          </label>
          <div className="grid grid--two">
            <label className="field">
              <span>Runtime</span>
              <select value={draft.runtime} onChange={(event) => setDraft({ ...draft, runtime: event.target.value })}>
                {RUNTIMES.map((runtime) => (
                  <option key={runtime} value={runtime}>
                    {runtime}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Quantization</span>
              <select
                value={draft.quantization}
                onChange={(event) => setDraft({ ...draft, quantization: event.target.value })}
              >
                {QUANTIZATIONS.map((scheme) => (
                  <option key={scheme || "none"} value={scheme}>
                    {scheme || "runtime default"}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>GPU</span>
              <select value={draft.gpu} onChange={(event) => setDraft({ ...draft, gpu: event.target.value })}>
                {GPUS.map((gpu) => (
                  <option key={gpu} value={gpu}>
                    {gpu}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>GPUs</span>
              <input
                type="number"
                min={1}
                max={8}
                value={draft.gpuCount}
                onChange={(event) => setDraft({ ...draft, gpuCount: Number(event.target.value) })}
              />
            </label>
            <label className="field">
              <span>Lease</span>
              <input
                value={draft.ttl}
                onChange={(event) => setDraft({ ...draft, ttl: event.target.value })}
                placeholder="1h (default, 6h maximum)"
              />
            </label>
            <label className="field">
              <span>Idle timeout</span>
              <input
                value={draft.idleTimeout}
                onChange={(event) => setDraft({ ...draft, idleTimeout: event.target.value })}
                placeholder="15m (default); 0 keeps it for the lease"
              />
            </label>
            <label className="field">
              <span>Revision (optional)</span>
              <input
                value={draft.revision}
                onChange={(event) => setDraft({ ...draft, revision: event.target.value })}
                placeholder="main"
              />
            </label>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.sidecar}
              onChange={(event) => setDraft({ ...draft, sidecar: event.target.checked })}
            />
            <span>
              Put a sidecar in front: answers <code>/healthz</code> while the model loads and
              stays the address you call
            </span>
          </label>
          <button type="button" className="button" disabled={busy || !draft.model.trim()} onClick={() => void start()}>
            <Server size={14} aria-hidden /> serve
          </button>
        </motion.section>

        <motion.section className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <h2 className="card__title">
            <Tag size={16} aria-hidden /> Aliases
          </h2>
          <p className="muted">
            A name a deployment keeps while its weights change. Serve <code>alias://name</code>{" "}
            and moving the alias moves the deployment.
          </p>
          <div className="grid grid--two">
            <label className="field">
              <span>Name</span>
              <input
                value={aliasForm.name}
                onChange={(event) => setAliasForm({ ...aliasForm, name: event.target.value })}
                placeholder="qwen-prod"
              />
            </label>
            <label className="field">
              <span>Model</span>
              <input
                value={aliasForm.model}
                onChange={(event) => setAliasForm({ ...aliasForm, model: event.target.value })}
                placeholder="Qwen/Qwen2.5-0.5B-Instruct"
              />
            </label>
          </div>
          <div className="grid grid--two">
            <label className="field">
              <span>Quantization</span>
              <select
                value={aliasForm.quantization}
                onChange={(event) => setAliasForm({ ...aliasForm, quantization: event.target.value })}
              >
                {QUANTIZATIONS.map((scheme) => (
                  <option key={scheme || "none"} value={scheme}>
                    {scheme || "none"}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>&nbsp;</span>
              <button type="button" className="button" onClick={() => void defineAlias()}>
                save alias
              </button>
            </div>
          </div>
          {aliases.length === 0 ? (
            <p className="muted">No aliases yet.</p>
          ) : (
            <ul className="list">
              {aliases.map((alias) => (
                <li key={alias.name} className="list__row">
                  <code>alias://{alias.name}</code>
                  <span className="muted">
                    {alias.model}
                    {alias.revision ? ` @ ${alias.revision}` : ""}
                    {alias.quantization ? ` · ${alias.quantization}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </motion.section>
      </div>

      <section className="card">
        <h2 className="card__title">Servings</h2>
        {servings.length === 0 ? (
          <EmptyState title="Nothing is serving" hint="Start a model above; only its name is required." />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Model</th>
                <th>Runtime</th>
                <th>Quant</th>
                <th>Accelerator</th>
                <th>State</th>
                <th>Lease</th>
                <th>Idle</th>
                <th>Endpoint</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {servings.map((serving) => (
                <tr
                  key={serving.id}
                  className={serving.id === selected ? "table__row--active" : undefined}
                  onClick={() => setSelected(serving.id)}
                >
                  <td>{serving.name}</td>
                  <td>
                    <code>{serving.source || serving.model}</code>
                    {serving.alias ? <span className="muted"> → {serving.model}</span> : null}
                  </td>
                  <td>{serving.runtime}</td>
                  <td>{serving.quantization || "—"}</td>
                  <td>{gpuLabel(serving)}</td>
                  <td>
                    <StatusPill state={pillState(serving.state)} />
                  </td>
                  <td>{leaseLeft(serving)}</td>
                  <td>{idleLeft(serving)}</td>
                  <td>
                    {reachable(serving) ? <code>{displayEndpoint(serving)}</code> : <span className="muted">—</span>}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="button button--ghost"
                      disabled={serving.state !== "running" || busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        void keepAlive(serving);
                      }}
                    >
                      <RefreshCw size={12} aria-hidden /> keep
                    </button>{" "}
                    <button
                      type="button"
                      className="button button--ghost"
                      disabled={serving.state === "stopped" || busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        void stop(serving);
                      }}
                    >
                      <Square size={12} aria-hidden /> stop
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {current ? (
        <section className="card">
          <h2 className="card__title">
            <Terminal size={16} aria-hidden /> {current.name} · {current.model}
            {current.revision ? ` @ ${current.revision}` : ""}
          </h2>
          <div className="row">
            <button type="button" className="button button--ghost" onClick={() => setLayer("model")}>
              model log
            </button>
            <button
              type="button"
              className="button button--ghost"
              disabled={!current.sidecar}
              onClick={() => setLayer("sidecar")}
            >
              sidecar log
            </button>
            <button type="button" className="button button--ghost" onClick={() => void again(current)}>
              give me the url again
            </button>
            <span className="muted">
              {current.gpu} × {current.gpu_count} · port {current.port} · updated{" "}
              {relative(current.updated_at)}
            </span>
          </div>
          {logs.length === 0 ? (
            <p className="muted">
              No output yet. A model that is loading prints nothing for a minute at a time; the
              log is what tells a slow load from a crash.
            </p>
          ) : (
            <pre className="log">{logs.join("\n")}</pre>
          )}
        </section>
      ) : null}
    </>
  );
}
