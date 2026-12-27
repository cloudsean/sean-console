import { useCallback, useEffect, useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Tabs from "@cloudscape-design/components/tabs";
import Table from "@cloudscape-design/components/table";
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

function tone(state: AccountState): "success" | "warning" | "error" | "stopped" | "pending" {
  if (state === "active") return "success";
  if (state === "draining" || state === "standby") return "warning";
  if (state === "disabled" || state === "unavailable") return "error";
  return "stopped";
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

  const targetOption = list.items.find((item) => item.id === target) ?? list.items[0];

  return (
    <ContentLayout
      header={
        <PageHeader
          title="Compute accounts"
          subtitle="Register every Modal workspace here, then let the scheduler pick between them"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <StatusIndicator type={demo ? "warning" : "success"}>{demo ? "seeded data" : "live"}</StatusIndicator>
              <Button
                disabled={demo || checking}
                onClick={() => void checkEveryAccount()}
              >
                {checking ? "checking" : "check all"}
              </Button>
            </SpaceBetween>
          }
        />
      }
    >
      <SpaceBetween size="l">
        {outOfCluster.length > 0 ? (
          <Alert type="error" header="Accounts out of the cluster">
            {outOfCluster.map((account) => account.display_name).join(", ")}. The scheduler no longer places work
            there. Check them to bring one back.
          </Alert>
        ) : null}

        {message ? (
          <Alert
            type={message.kind === "ok" ? "success" : "error"}
            dismissible
            onDismiss={() => setMessage(null)}
          >
            {message.text}
          </Alert>
        ) : null}

        <ColumnLayout columns={4} variant="text-grid">
          <MetricCard label="Accounts" value={list.items.length} hint={`${countOf("active")} active`} />
          <MetricCard label="Allocated on active" value={money(allocated)} hint="operator allocation" />
          <MetricCard
            label="Refusing work"
            value={refusing}
            hint={`${countOf("draining")} draining · ${countOf("disabled")} disabled`}
          />
          <MetricCard label="Standby" value={countOf("standby")} hint="held for overflow" />
        </ColumnLayout>

        <Container header={<Header variant="h2">Register a provider account</Header>}>
          <Form
            actions={
              <Button variant="primary" onClick={() => void register()}>
                register
              </Button>
            }
          >
            <ColumnLayout columns={3}>
              <FormField label="display name">
                <Input
                  value={form.display_name}
                  onChange={({ detail }) => setForm({ ...form, display_name: detail.value })}
                  placeholder="Compute Pool E"
                />
              </FormField>
              <FormField label="modal workspace">
                <Input
                  value={form.workspace_id}
                  onChange={({ detail }) => setForm({ ...form, workspace_id: detail.value })}
                  placeholder="sean-pool-e"
                />
              </FormField>
              <FormField label="region">
                <Input
                  value={form.region}
                  onChange={({ detail }) => setForm({ ...form, region: detail.value })}
                  placeholder="us-east"
                />
              </FormField>
              <FormField
                label="credential reference"
                constraintText="a reference such as env:MODAL_TOKEN_ID or vault://sean/modal/e — never the token itself"
              >
                <Input
                  value={form.credential_reference}
                  onChange={({ detail }) => setForm({ ...form, credential_reference: detail.value })}
                />
              </FormField>
              <FormField label="gpu classes" constraintText={GPU_CLASSES.join(" · ")}>
                <Input
                  value={form.allowed_gpu_classes}
                  onChange={({ detail }) => setForm({ ...form, allowed_gpu_classes: detail.value })}
                />
              </FormField>
              <FormField label="max gpus">
                <Input
                  type="number"
                  value={form.max_gpu_count}
                  onChange={({ detail }) => setForm({ ...form, max_gpu_count: detail.value })}
                />
              </FormField>
              <FormField label="priority">
                <Input
                  type="number"
                  value={form.priority}
                  onChange={({ detail }) => setForm({ ...form, priority: detail.value })}
                />
              </FormField>
              <FormField label="allocated budget">
                <Input
                  value={form.budget}
                  onChange={({ detail }) => setForm({ ...form, budget: detail.value })}
                />
              </FormField>
            </ColumnLayout>
          </Form>
        </Container>

        <Container header={<Header variant="h2">Add a Modal account</Header>}>
          <Tabs
            activeTabId={mode}
            onChange={({ detail }) => setMode(detail.activeTabId as "token" | "login")}
            tabs={[
              {
                id: "token",
                label: "paste a token",
                content: (
                  <Form>
                    <ColumnLayout columns={3}>
                      <FormField
                        label="account"
                        constraintText="the token is proved against Modal before anything is stored, and neither this page nor the control plane keeps it"
                      >
                        <Select
                          selectedOption={
                            targetOption
                              ? { label: `${targetOption.display_name} · ${targetOption.workspace_id}`, value: targetOption.id }
                              : null
                          }
                          onChange={({ detail }) => setTarget(detail.selectedOption.value ?? "")}
                          options={list.items.map((account) => ({
                            label: `${account.display_name} · ${account.workspace_id}`,
                            value: account.id,
                          }))}
                          placeholder="choose an account"
                        />
                      </FormField>
                      <FormField label="token id">
                        <Input
                          value={tokenId}
                          onChange={({ detail }) => setTokenId(detail.value)}
                          placeholder="ak-..."
                          type="text"
                          autoComplete={false}
                        />
                      </FormField>
                      <FormField label="token secret">
                        <Input
                          value={tokenSecret}
                          onChange={({ detail }) => setTokenSecret(detail.value)}
                          placeholder="as-..."
                          type="password"
                          autoComplete={false}
                        />
                      </FormField>
                    </ColumnLayout>
                    <Box margin={{ top: "m" }}>
                      <Button
                        variant="primary"
                        disabled={installing || !tokenId.trim() || !tokenSecret.trim()}
                        onClick={() => void installToken()}
                      >
                        {installing ? "verifying" : "install token"}
                      </Button>
                    </Box>
                  </Form>
                ),
              },
              {
                id: "login",
                label: "log in with Modal",
                content: (
                  <SpaceBetween size="m">
                    <Box color="text-body-secondary">
                      opens Modal&apos;s own approval page; the token is created there and sent to the provider, never to
                      this browser
                    </Box>
                    <Box>
                      <Button variant="primary" disabled={installing} onClick={() => void startLogin()}>
                        {installing ? "starting" : "start login"}
                      </Button>
                    </Box>
                    {login ? (
                      <Box>
                        <Box variant="awsui-key-label">flow {login.state}</Box>
                        {login.state === "pending" ? (
                          <>
                            <Box>
                              Open <Link href={login.web_url} external>
                                {login.web_url}
                              </Link>{" "}
                              and confirm the code{" "}
                              <Box variant="code" display="inline">
                                {login.code}
                              </Box>
                            </Box>
                            <Box color="text-body-secondary" fontSize="body-s">
                              this page checks again every few seconds
                            </Box>
                          </>
                        ) : (
                          <Box>
                            {login.state === "done"
                              ? `registered as ${login.workspace ?? login.account_id}`
                              : login.detail || `the flow ended ${login.state}`}
                          </Box>
                        )}
                      </Box>
                    ) : null}
                  </SpaceBetween>
                ),
              },
            ]}
          />
        </Container>

        <Table
          trackBy="id"
          items={list.items}
          stripedRows
          header={
            <Header
              variant="h2"
              counter={`(${list.items.length})`}
              description={demo ? "the control plane did not answer, so this is seeded data" : undefined}
            >
              Accounts
            </Header>
          }
          columnDefinitions={[
            {
              id: "account",
              header: "Account",
              cell: (account: ProviderAccount) => (
                <Box>
                  <Box variant="strong">{account.display_name}</Box>
                  <Box color="text-body-secondary" fontSize="body-s" className="sean-mono">
                    {account.workspace_id}
                    {account.region ? ` · ${account.region}` : ""} · gen {account.generation}
                  </Box>
                </Box>
              ),
            },
            {
              id: "state",
              header: "State",
              cell: (account: ProviderAccount) => (
                <StatusIndicator type={tone(account.state)}>{account.state}</StatusIndicator>
              ),
            },
            {
              id: "health",
              header: "Health",
              cell: (account: ProviderAccount) => {
                const measured = health[account.id];
                if (!measured) {
                  return (
                    <Box color="text-body-secondary" fontSize="body-s">
                      not checked
                    </Box>
                  );
                }
                return (
                  <StatusIndicator type={measured.healthy ? "success" : "error"}>
                    {measured.healthy ? "answered" : "failing"}
                  </StatusIndicator>
                );
              },
            },
            {
              id: "gpus",
              header: "GPUs",
              cell: (account: ProviderAccount) => (
                <span className="sean-mono">
                  {account.allowed_gpu_classes.join(", ") || "—"} · max {account.max_gpu_count}
                </span>
              ),
            },
            {
              id: "credential",
              header: "Credential",
              cell: (account: ProviderAccount) => (
                <span className="sean-mono">
                  <Box color="text-body-secondary" display="inline" fontSize="body-s">
                    {account.credential_reference}
                  </Box>
                </span>
              ),
            },
            {
              id: "budget",
              header: "Budget",
              cell: (account: ProviderAccount) => (
                <span className="sean-mono">
                  {money(account.allocated_budget_minor)} {account.currency}
                </span>
              ),
            },
            {
              id: "updated",
              header: "Updated",
              cell: (account: ProviderAccount) => (
                <Box color="text-body-secondary" fontSize="body-s">
                  {relative(account.updated_at)}
                </Box>
              ),
            },
            {
              id: "actions",
              header: "Actions",
              cell: (account: ProviderAccount) => (
                <SpaceBetween direction="horizontal" size="xs">
                  {ADMIN_STATES.filter((state) => state !== account.state).map((state) => (
                    <Button
                      key={state}
                      variant="inline-link"
                      disabled={demo || pending === account.id}
                      onClick={() => void setState(account, state)}
                    >
                      {state}
                    </Button>
                  ))}
                  <Button
                    variant="inline-link"
                    disabled={demo || pending === account.id}
                    onClick={() => void check(account)}
                  >
                    check
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={
            <EmptyState
              title="No accounts registered"
              hint="Register the first Modal workspace above, or with the control plane's /admin/accounts page."
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
