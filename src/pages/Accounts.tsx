import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Activity, Ban, CirclePlus, PowerOff, ShieldCheck, Wallet } from "lucide-react";
import type { Client } from "../api/client";
import { demoAccounts } from "../api/demo";
import type { AccountCheck, AccountState, AccountsList, LoginFlow, ProviderAccount } from "../api/types";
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

/** The account part of a check result, which is what the list holds. */
function omitCheck(checked: AccountCheck): ProviderAccount {
  const { healthy: _healthy, detail: _detail, ...account } = checked;
  return account;
}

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
  // Health is not stored on the account: only the provider can answer it, and the
  // answer is true as of the moment it was asked. Keeping it here means the page never
  // shows a stale "ok" as if it had just been measured.
  const [health, setHealth] = useState<Record<string, { healthy: boolean; detail: string; at: number }>>({});
  const [checking, setChecking] = useState(false);
  // Two ways in, and the difference matters: a pasted token is a secret in a browser
  // field, while a login never shows one at all. Both end as a credential the provider
  // holds, so neither is a "less real" account afterwards.
  const [mode, setMode] = useState<"token" | "login">("token");
  const [target, setTarget] = useState("");
  const [tokenId, setTokenId] = useState("");
  const [tokenSecret, setTokenSecret] = useState("");
  const [installing, setInstalling] = useState(false);
  const [login, setLogin] = useState<LoginFlow | null>(null);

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

  async function installToken() {
    const account = list.items.find((item) => item.id === target) ?? list.items[0];
    if (!account) {
      setMessage({ kind: "bad", text: "register the account first, so the token has somewhere to go" });
      return;
    }
    setInstalling(true);
    setMessage(null);
    const result = await client.installCredential(account.id, tokenId.trim(), tokenSecret.trim());
    setInstalling(false);
    // The fields are cleared whatever happened: a secret left in a form is a secret in a
    // screenshot.
    setTokenId("");
    setTokenSecret("");
    if (!result.ok || !result.data) {
      setMessage({ kind: "bad", text: result.error ?? "the control plane could not install that token" });
      return;
    }
    setHealth((current) => ({
      ...current,
      [account.id]: { healthy: result.data!.healthy, detail: result.data!.detail, at: Date.now() },
    }));
    setList((current) => ({
      count: current.items.length,
      items: current.items.map((item) => (item.id === account.id ? omitCheck(result.data!) : item)),
    }));
    setMessage(
      result.data.healthy
        ? { kind: "ok", text: `${account.display_name} is in the cluster as ${result.data.detail}` }
        : { kind: "bad", text: `Modal refused the token: ${result.data.detail}` },
    );
  }

  async function startLogin() {
    setInstalling(true);
    setMessage(null);
    const started = await client.beginLogin();
    setInstalling(false);
    if (!started.ok || !started.data) {
      setMessage({ kind: "bad", text: started.error ?? "the provider would not start a login" });
      return;
    }
    setLogin(started.data.login);
  }

  // While a login is pending the page asks again: the approval happens in another
  // window, so nothing here can be told when it lands.
  useEffect(() => {
    if (!login || login.state !== "pending") return;
    const timer = window.setInterval(async () => {
      const polled = await client.loginState(login.flow_id);
      const next = polled.data?.login;
      if (!next) return;
      if (next.state === "pending") return;
      setLogin(next);
      if (next.state === "done") {
        setMessage({ kind: "ok", text: `logged in to ${next.workspace ?? next.account_id}; the account is usable` });
        await refresh();
      } else {
        setMessage({ kind: "bad", text: next.detail || `login ${next.state}` });
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [login, client, refresh]);

  async function check(account: ProviderAccount) {
    setPending(account.id);
    setMessage(null);
    const result = await client.checkAccount(account.id);
    setPending(null);
    if (!result.ok || !result.data) {
      setMessage({ kind: "bad", text: result.error ?? "the control plane could not check that account" });
      return;
    }
    setHealth((current) => ({
      ...current,
      [account.id]: { healthy: result.data!.healthy, detail: result.data!.detail, at: Date.now() },
    }));
    setList((current) => ({
      count: current.items.length,
      items: current.items.map((item) => (item.id === account.id ? omitCheck(result.data!) : item)),
    }));
    if (!result.data.healthy) {
      setMessage({
        kind: "bad",
        text: `${account.display_name} left the cluster: ${result.data.detail || "the provider refused it"}`,
      });
    }
  }

  async function checkEveryAccount() {
    setChecking(true);
    setMessage(null);
    const result = await client.checkAllAccounts();
    setChecking(false);
    if (!result.ok || !result.data) {
      setMessage({ kind: "bad", text: result.error ?? "the control plane could not check the accounts" });
      return;
    }
    const measured: Record<string, { healthy: boolean; detail: string; at: number }> = {};
    for (const account of result.data.accounts) {
      measured[account.id] = { healthy: account.healthy, detail: account.detail, at: Date.now() };
    }
    setHealth(measured);
    const broken = result.data.accounts.filter((account) => !account.healthy);
    setList((current) => ({
      count: current.items.length,
      items: current.items.map((item) => {
        const measuredAccount = result.data!.accounts.find((entry) => entry.id === item.id);
        return measuredAccount ? omitCheck(measuredAccount) : item;
      }),
    }));
    setMessage(
      broken.length === 0
        ? { kind: "ok", text: `all ${result.data.accounts.length} accounts answered` }
        : {
            kind: "bad",
            text: `${broken.length} of ${result.data.accounts.length} accounts left the cluster: ${broken
              .map((account) => account.display_name)
              .join(", ")}`,
          },
    );
  }

  const states = new Map<AccountState, number>();
  let allocated = 0;
  for (const account of list.items) {
    states.set(account.state, (states.get(account.state) ?? 0) + 1);
    if (account.state === "active") allocated += account.allocated_budget_minor;
  }
  const countOf = (state: AccountState): number => states.get(state) ?? 0;
  const outOfCluster = list.items.filter((account) => account.state === "disabled" || account.state === "unavailable");
  const refusing = countOf("draining") + countOf("disabled") + countOf("unavailable");

  return (
    <>
      <PageHeader
        title="Compute accounts"
        subtitle="Register every Modal workspace here, then let the scheduler pick between them"
        actions={
          <>
            {demo ? <span className="pill pill--warn">seeded data</span> : <span className="pill pill--ok">live</span>}
            <button
              type="button"
              className="btn btn--tiny"
              disabled={demo || checking}
              onClick={() => void checkEveryAccount()}
              title="Ask the provider about every account; a broken one leaves the cluster"
            >
              <Activity size={14} aria-hidden /> {checking ? "checking" : "check all"}
            </button>
          </>
        }
      />

      {outOfCluster.length > 0 ? (
        <p className="alert">
          {outOfCluster.length} account{outOfCluster.length === 1 ? "" : "s"} out of the cluster:{" "}
          {outOfCluster.map((account) => account.display_name).join(", ")}. The scheduler no longer places work
          there. Check them to bring one back.
        </p>
      ) : null}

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

      <section className="card">
        <header className="card__head">
          <span className="card__label">Add a Modal account</span>
          <div className="row row--tight">
            <button
              type="button"
              className={`btn btn--tiny${mode === "token" ? " btn--primary" : ""}`}
              onClick={() => setMode("token")}
            >
              paste a token
            </button>
            <button
              type="button"
              className={`btn btn--tiny${mode === "login" ? " btn--primary" : ""}`}
              onClick={() => setMode("login")}
            >
              log in with Modal
            </button>
          </div>
        </header>

        {mode === "token" ? (
          <div className="form">
            <label className="field">
              <span className="muted small">account</span>
              <select value={target || list.items[0]?.id || ""} onChange={(event) => setTarget(event.target.value)}>
                {list.items.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.display_name} · {account.workspace_id}
                  </option>
                ))}
              </select>
              <span className="muted small">
                the token is proved against Modal before anything is stored, and neither this page nor the control
                plane keeps it
              </span>
            </label>
            <label className="field">
              <span className="muted small">token id</span>
              <input
                value={tokenId}
                onChange={(event) => setTokenId(event.target.value)}
                placeholder="ak-..."
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="field">
              <span className="muted small">token secret</span>
              <input
                value={tokenSecret}
                onChange={(event) => setTokenSecret(event.target.value)}
                placeholder="as-..."
                type="password"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <div className="field field--action">
              <button
                type="button"
                className="btn btn--primary"
                disabled={installing || !tokenId.trim() || !tokenSecret.trim()}
                onClick={() => void installToken()}
              >
                {installing ? "verifying" : "install token"}
              </button>
            </div>
          </div>
        ) : (
          <div className="form">
            <div className="field">
              <span className="muted small">Modal login</span>
              <button type="button" className="btn btn--primary" disabled={installing} onClick={() => void startLogin()}>
                {installing ? "starting" : "start login"}
              </button>
              <span className="muted small">
                opens Modal&apos;s own approval page; the token is created there and sent to the provider, never to this
                browser
              </span>
            </div>
            {login ? (
              <div className="field">
                <span className="muted small">flow {login.state}</span>
                {login.state === "pending" ? (
                  <>
                    <p className="small">
                      Open{" "}
                      <a href={login.web_url} target="_blank" rel="noreferrer noopener">
                        {login.web_url}
                      </a>{" "}
                      and confirm the code <strong className="mono">{login.code}</strong>
                    </p>
                    <p className="muted small">this page checks again every few seconds</p>
                  </>
                ) : (
                  <p className="small">
                    {login.state === "done"
                      ? `registered as ${login.workspace ?? login.account_id}`
                      : login.detail || `the flow ended ${login.state}`}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}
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
                <th scope="col">Health</th>
                <th scope="col">GPUs</th>
                <th scope="col">Credential</th>
                <th scope="col">Budget</th>
                <th scope="col">Updated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((account, index) => {
                const measured = health[account.id];
                return (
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
                  <td>
                    {measured ? (
                      <span className={`pill ${measured.healthy ? "pill--ok" : "pill--bad"}`} title={measured.detail}>
                        {measured.healthy ? "answered" : "failing"}
                      </span>
                    ) : (
                      <span className="pill pill--muted" title="not asked since this page loaded">
                        not checked
                      </span>
                    )}
                  </td>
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
                      <button
                        type="button"
                        className="btn btn--tiny"
                        disabled={demo || pending === account.id}
                        onClick={() => void check(account)}
                        title="Ask the provider whether this account still works"
                      >
                        <Activity size={12} aria-hidden /> check
                      </button>
                    </div>
                  </td>
                </motion.tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
