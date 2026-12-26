import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, CirclePlus, PowerOff, ShieldCheck, Wallet } from "lucide-react";
import type { Client } from "../api/client";
import { demoAccounts } from "../api/demo";
import type { AccountState, AccountsList, ProviderAccount } from "../api/types";
import { ADMIN_STATES, GPU_CLASSES } from "../api/types";
import { MetricCard } from "../components/MetricCard";
import { EmptyState, PageHeader } from "../components/Shell";
import { money, relative } from "../lib/format";

const emptyForm = {
  display_name: "",
  workspace_id: "",
  region: "",
  credential_reference: "env:MODAL_TOKEN_ID",
  allowed_gpu_classes: "A10G" as string,
  max_gpu_count: "1",
  priority: "100",
  budget: "100",
  currency: "USD",
};

function tone(state: AccountState): string {
  if (state === "active") return "pill--ok";
  if (state === "draining" || state === "standby") return "pill--warn";
  if (state === "disabled" || state === "unavailable") return "pill--bad";
  return "pill--muted";
}

export function Accounts({ client, onDemo }: { client: Client; onDemo: (source: string) => void }) {
  const [list, setList] = useState<AccountsList>(demoAccounts);
  const [demo, setDemo] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await client.listAccounts();
    if (result.ok && result.data?.items) {
      setList(result.data);
      setDemo(false);
      return;
    }
    setDemo(true);
    onDemo("accounts");
  }, [client, onDemo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function register() {
    setMessage(null);
    const created = await client.createAccount({
      display_name: form.display_name.trim(),
      workspace_id: form.workspace_id.trim(),
      region: form.region.trim() || undefined,
      credential_reference: form.credential_reference.trim(),
      allowed_gpu_classes: form.allowed_gpu_classes
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      max_gpu_count: Number(form.max_gpu_count),
      priority: Number(form.priority),
      allocated_budget_minor: Math.round(Number(form.budget) * 100),
      currency: form.currency.trim().toUpperCase(),
    });
    if (!created.ok) {
      setMessage({ kind: "bad", text: created.error ?? "the control plane refused the account" });
      return;
    }
    setMessage({ kind: "ok", text: `${created.data?.display_name ?? "account"} registered` });
    setForm(emptyForm);
    await refresh();
  }

  async function setState(account: ProviderAccount, state: AccountState) {
    setPending(account.id);
    setMessage(null);
    const patched = await client.patchAccount(account.id, { state });
    setPending(null);
    if (!patched.ok) {
      setMessage({ kind: "bad", text: patched.error ?? `could not set ${state}` });
      return;
    }
    setList((current) => ({
      count: current.items.length,
      items: current.items.map((item) => (item.id === account.id ? patched.data ?? item : item)),
    }));
  }

  const states = new Map<AccountState, number>();
  let allocated = 0;
  for (const account of list.items) {
    states.set(account.state, (states.get(account.state) ?? 0) + 1);
    if (account.state === "active") allocated += account.allocated_budget_minor;
  }
  const countOf = (state: AccountState): number => states.get(state) ?? 0;
  const refusing = countOf("draining") + countOf("disabled") + countOf("unavailable");

  return (
    <>
      <PageHeader
        title="Compute accounts"
        subtitle="Register every Modal workspace here, then let the scheduler pick between them"
        actions={demo ? <span className="pill pill--warn">seeded data</span> : <span className="pill pill--ok">live</span>}
      />

      <section className="metrics">
        <MetricCard label="Accounts" value={list.items.length} icon={ShieldCheck} hint={`${countOf("active")} active`} />
        <MetricCard label="Allocated on active" value={allocated} format={money} icon={Wallet} hint="operator allocation" />
        <MetricCard label="Refusing work" value={refusing} icon={Ban} accent="warn" hint={`${countOf("draining")} draining · ${countOf("disabled")} disabled`} />
        <MetricCard label="Standby" value={countOf("standby")} icon={PowerOff} accent="info" hint="held for overflow" />
      </section>

      <section className="card">
        <header className="card__head">
          <span className="card__label">Register a provider account</span>
          <CirclePlus size={16} aria-hidden className="card__icon" />
        </header>
        <div className="form">
          <label className="field">
            <span className="muted small">display name</span>
            <input value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} placeholder="Compute Pool E" />
          </label>
          <label className="field">
            <span className="muted small">modal workspace</span>
            <input value={form.workspace_id} onChange={(event) => setForm({ ...form, workspace_id: event.target.value })} placeholder="sean-pool-e" spellCheck={false} />
          </label>
          <label className="field">
            <span className="muted small">region</span>
            <input value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} placeholder="us-east" spellCheck={false} />
          </label>
          <label className="field">
            <span className="muted small">credential reference</span>
            <input value={form.credential_reference} onChange={(event) => setForm({ ...form, credential_reference: event.target.value })} spellCheck={false} />
            <span className="muted small">a reference such as env:MODAL_TOKEN_ID or vault://sean/modal/e — never the token itself</span>
          </label>
          <label className="field">
            <span className="muted small">gpu classes</span>
            <input value={form.allowed_gpu_classes} onChange={(event) => setForm({ ...form, allowed_gpu_classes: event.target.value })} spellCheck={false} />
            <span className="muted small">{GPU_CLASSES.join(" · ")}</span>
          </label>
          <label className="field">
            <span className="muted small">max gpus</span>
            <input value={form.max_gpu_count} onChange={(event) => setForm({ ...form, max_gpu_count: event.target.value })} inputMode="numeric" />
          </label>
          <label className="field">
            <span className="muted small">priority</span>
            <input value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} inputMode="numeric" />
          </label>
          <label className="field">
            <span className="muted small">allocated budget</span>
            <input value={form.budget} onChange={(event) => setForm({ ...form, budget: event.target.value })} inputMode="decimal" />
          </label>
          <div className="field field--action">
            <button type="button" className="btn btn--primary" onClick={() => void register()}>
              register
            </button>
          </div>
        </div>
        <AnimatePresence>
          {message ? (
            <motion.p
              className={`alert ${message.kind === "ok" ? "alert--ok" : ""}`}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {message.text}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </section>

      <section className="card card--table">
        <header className="card__head">
          <span className="card__label">Accounts</span>
          {demo ? <span className="muted small">the control plane did not answer, so this is seeded data</span> : null}
        </header>
        {list.items.length === 0 ? (
          <EmptyState title="No accounts registered" hint="Register the first Modal workspace above, or with the control plane's /admin/accounts page." />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">State</th>
                <th scope="col">GPUs</th>
                <th scope="col">Credential</th>
                <th scope="col">Budget</th>
                <th scope="col">Updated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((account, index) => (
                <motion.tr
                  key={account.id}
                  className="table__row"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                >
                  <td>
                    <p className="table__title">{account.display_name}</p>
                    <p className="muted small mono">
                      {account.workspace_id}
                      {account.region ? ` · ${account.region}` : ""} · gen {account.generation}
                    </p>
                  </td>
                  <td><span className={`pill ${tone(account.state)}`}>{account.state}</span></td>
                  <td className="mono small">{account.allowed_gpu_classes.join(", ") || "—"} · max {account.max_gpu_count}</td>
                  <td className="mono small muted">{account.credential_reference}</td>
                  <td className="mono small">{money(account.allocated_budget_minor)} {account.currency}</td>
                  <td className="muted small">{relative(account.updated_at)}</td>
                  <td>
                    <div className="row row--tight">
                      {ADMIN_STATES.filter((state) => state !== account.state).map((state) => (
                        <button
                          key={state}
                          type="button"
                          className="btn btn--tiny"
                          disabled={demo || pending === account.id}
                          onClick={() => void setState(account, state)}
                        >
                          {state}
                        </button>
                      ))}
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
