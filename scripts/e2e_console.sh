#!/usr/bin/env bash
# End-to-end: the console's own dev server talks to the real control plane, the real
# telemetry gateway, the real notebook gateway and a real Python kernel. Every request
# below goes through the Vite proxy, on the same paths the browser uses.
#
#   ./scripts/e2e_console.sh
#
# Needs: node >= 22, go, python3, curl, jq, and the sibling checkouts
# sean-control, sean-observability, sean-notebook-gateway, sean-kernel.
set -uo pipefail

HERE=$(cd "$(dirname "$0")/.." && pwd)
SIBLINGS=$(cd "$HERE/.." && pwd)
# Sibling checkouts live in a directory named after the repository, which differs
# between a plain clone and the workspace layout, so look in both places.
locate() {
  local candidate
  for candidate in "$SIBLINGS/github__cloudsean__$1" "$SIBLINGS/$1"; do
    if [ -d "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done
  printf '%s' "$SIBLINGS/$1"
}

CONTROL_SRC=${SEAN_CONTROL_SRC:-$(locate sean-control)}
TELEMETRY_SRC=${SEAN_OBSERVABILITY_SRC:-$(locate sean-observability)}
GATEWAY_SRC=${SEAN_GATEWAY_SRC:-$(locate sean-notebook-gateway)}
KERNEL_SRC=${SEAN_KERNEL_SRC:-$(locate sean-kernel)}

CONTROL_PORT=${CONTROL_PORT:-18080}
TELEMETRY_PORT=${TELEMETRY_PORT:-18087}
GATEWAY_PORT=${GATEWAY_PORT:-18088}
KERNEL_PORT=${KERNEL_PORT:-18089}
CONSOLE_PORT=${CONSOLE_PORT:-15174}
KERNEL_TOKEN=${KERNEL_TOKEN:-e2e-kernel-token}
TICKET_SECRET=${TICKET_SECRET:-e2e-ticket-secret}
TENANT=${TENANT:-11111111-1111-4111-8111-111111111111}
OWNER=${OWNER:-e2e-user}

CONSOLE="http://127.0.0.1:${CONSOLE_PORT}"
work=$(mktemp -d)
checks=0
failures=0
pids=()

for repo in "$CONTROL_SRC" "$TELEMETRY_SRC" "$GATEWAY_SRC" "$KERNEL_SRC"; do
  if [ ! -d "$repo" ]; then
    echo "SKIP missing checkout: $repo" >&2
    exit 0
  fi
done

check() {
  checks=$((checks + 1))
  if [ "$1" = "1" ]; then
    printf 'PASS %s\n' "$2"
  else
    printf 'FAIL %s (%s)\n' "$2" "${3:-}"
    failures=$((failures + 1))
  fi
}

cleanup() {
  for pid in "${pids[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

wait_for() {
  for _ in $(seq 1 150); do
    if curl -fsS --max-time 1 "$1" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.2
  done
  return 1
}

echo "== building the three Go services"
(cd "$CONTROL_SRC" && GOFLAGS=-mod=mod go build -o "$work/control" ./cmd/control) || { echo "control build failed"; exit 1; }
(cd "$TELEMETRY_SRC" && GOFLAGS=-mod=mod go build -o "$work/telemetry" ./cmd/telemetry) || { echo "telemetry build failed"; exit 1; }
(cd "$GATEWAY_SRC" && GOFLAGS=-mod=mod go build -o "$work/gateway" ./cmd/gateway) || { echo "gateway build failed"; exit 1; }

echo "== starting the kernel on 127.0.0.1:$KERNEL_PORT"
PYTHONPATH="$KERNEL_SRC/src" SEAN_KERNEL_QUIET=1 python3 -m sean_kernel.server \
  --addr "127.0.0.1:$KERNEL_PORT" --token "$KERNEL_TOKEN" >"$work/kernel.log" 2>&1 &
pids+=($!)
wait_for "http://127.0.0.1:$KERNEL_PORT/healthz" || { echo "kernel did not start"; cat "$work/kernel.log"; exit 1; }

echo "== starting the gateway on 127.0.0.1:$GATEWAY_PORT"
"$work/gateway" -addr "127.0.0.1:$GATEWAY_PORT" -kernel-url "http://127.0.0.1:$KERNEL_PORT" \
  -kernel-token "$KERNEL_TOKEN" -ticket-secret "$TICKET_SECRET" >"$work/gateway.log" 2>&1 &
pids+=($!)
wait_for "http://127.0.0.1:$GATEWAY_PORT/healthz" || { echo "gateway did not start"; cat "$work/gateway.log"; exit 1; }

echo "== starting the control plane on 127.0.0.1:$CONTROL_PORT"
"$work/control" -addr "127.0.0.1:$CONTROL_PORT" >"$work/control.log" 2>&1 &
pids+=($!)
wait_for "http://127.0.0.1:$CONTROL_PORT/healthz" || { echo "control plane did not start"; cat "$work/control.log"; exit 1; }

echo "== starting the telemetry gateway on 127.0.0.1:$TELEMETRY_PORT"
"$work/telemetry" -addr "127.0.0.1:$TELEMETRY_PORT" >"$work/telemetry.log" 2>&1 &
pids+=($!)
wait_for "http://127.0.0.1:$TELEMETRY_PORT/healthz" || { echo "telemetry gateway did not start"; cat "$work/telemetry.log"; exit 1; }

echo "== starting the console dev server on $CONSOLE"
SEAN_CONTROL_URL="http://127.0.0.1:$CONTROL_PORT" \
SEAN_TELEMETRY_URL="http://127.0.0.1:$TELEMETRY_PORT" \
SEAN_NOTEBOOK_URL="http://127.0.0.1:$GATEWAY_PORT" \
VITE_SEAN_TENANT="$TENANT" VITE_SEAN_OWNER="$OWNER" \
npx vite --port "$CONSOLE_PORT" --strictPort >"$work/console.log" 2>&1 &
pids+=($!)
wait_for "$CONSOLE/" || { echo "console dev server did not start"; cat "$work/console.log"; exit 1; }
# A stale server on this port answers the wait above and then tests somebody else's
# build, which is how a run can pass against code that is not in this checkout.
if grep -qi "already in use" "$work/console.log"; then
  echo "port ${CONSOLE_PORT} is in use by another process; stop it or set CONSOLE_PORT" >&2
  cat "$work/console.log" >&2
  exit 1
fi

tenant_header=(-H "X-Sean-Tenant: $TENANT")

echo "== the shell is served"
body=$(curl -fsS "$CONSOLE/" || true)
check "$(grep -q 'id="root"' <<<"$body" && echo 1 || echo 0)" "the shell renders a root element"

echo "== the control plane answers the console's job list"
jobs=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/jobs")
check "$(jq -e '.items | type == "array"' <<<"$jobs" >/dev/null && echo 1 || echo 0)" "GET /api/v1/jobs returns {items, page}" "$jobs"

echo "== an operator registers a provider account from the console"
account=$(curl -fsS -X POST "$CONSOLE/api/v1/admin/accounts" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"display_name":"E2E Pool","workspace_id":"sean-e2e-pool","region":"us-east","credential_reference":"env:MODAL_TOKEN_ID","allowed_gpu_classes":["A10G","A100-80GB"],"max_gpu_count":2,"priority":50,"allocated_budget_minor":250000,"currency":"USD"}')
account_id=$(jq -r .id <<<"$account")
check "$([ -n "$account_id" ] && [ "$account_id" != null ] && echo 1 || echo 0)" "POST /api/v1/admin/accounts creates the account" "$account"
check "$(jq -e '.allowed_gpu_classes == ["A10G","A100-80GB"] and .state == "registered"' <<<"$account" >/dev/null && echo 1 || echo 0)" "the account keeps its allow-list and registered state" "$account"

listed=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/admin/accounts")
check "$(jq -e --arg id "$account_id" 'any(.items[]; .id == $id)' <<<"$listed" >/dev/null && echo 1 || echo 0)" "the account is listed" "$listed"

drained=$(curl -fsS -X PATCH "$CONSOLE/api/v1/admin/accounts/$account_id" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -d '{"state":"draining"}')
check "$(jq -e '.state == "draining"' <<<"$drained" >/dev/null && echo 1 || echo 0)" "PATCH state drains the account" "$drained"

duplicate=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$CONSOLE/api/v1/admin/accounts" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"display_name":"E2E Pool","workspace_id":"sean-e2e-pool","credential_reference":"env:MODAL_TOKEN_ID","allowed_gpu_classes":["A10G"],"max_gpu_count":1,"priority":50,"allocated_budget_minor":1000,"currency":"USD"}')
check "$([ "$duplicate" = "409" ] && echo 1 || echo 0)" "a duplicate workspace is refused with 409" "$duplicate"

echo "== a job is submitted and the reconciler picks it up"
submitted=$(curl -fsS -X POST "$CONSOLE/api/v1/jobs" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: e2e-console-submit-1' \
  -d '{"apiVersion":"sean.cloud/v1","kind":"TrainingJob","metadata":{"name":"e2e-console-job"},"spec":{"entrypoint":{"command":["python","train.py"]},"resources":{"gpu":{"count":1,"type":"A100-80GB"}},"budget":{"max_cost":5}}}')
job_id=$(jq -r .job.id <<<"$submitted")
check "$([ -n "$job_id" ] && [ "$job_id" != null ] && echo 1 || echo 0)" "POST /api/v1/jobs creates the job" "$submitted"

replayed=$(curl -fsS -X POST "$CONSOLE/api/v1/jobs" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: e2e-console-submit-1' \
  -d '{"apiVersion":"sean.cloud/v1","kind":"TrainingJob","metadata":{"name":"e2e-console-job"},"spec":{"entrypoint":{"command":["python","train.py"]}}}')
check "$(jq -e '.idempotent == true and .job.id == "'"$job_id"'"' <<<"$replayed" >/dev/null && echo 1 || echo 0)" "the same Idempotency-Key replays the same job" "$replayed"

state=submitted
for _ in $(seq 1 60); do
  state=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/jobs/$job_id" | jq -r .state)
  [ "$state" != "submitted" ] && break
  sleep 0.25
done
check "$([ "$state" != "submitted" ] && echo 1 || echo 0)" "the reconciler moved the job past submitted (state=$state)"

listed_jobs=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/jobs")
check "$(jq -e --arg id "$job_id" 'any(.items[]; .id == $id)' <<<"$listed_jobs" >/dev/null && echo 1 || echo 0)" "the job is listed with its spec" "$listed_jobs"
check "$(jq -e --arg id "$job_id" 'all(.items[] | select(.id == $id); .spec.spec.resources.gpu.type == "A100-80GB")' <<<"$listed_jobs" >/dev/null && echo 1 || echo 0)" "the job keeps the GPU it asked for" "$listed_jobs"

echo "== a notebook becomes a training job from the console"
created_notebook=$(curl -fsS -X POST "$CONSOLE/api/v1/notebooks" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"apiVersion":"sean.cloud/v1","kind":"Notebook","metadata":{"name":"experiment"},"spec":{"session":{"idle_timeout":"15m"}}}')
notebook_id=$(jq -r .id <<<"$created_notebook")
check "$([ -n "$notebook_id" ] && [ "$notebook_id" != null ] && echo 1 || echo 0)" "POST /api/v1/notebooks creates the notebook" "$created_notebook"

saved_document=$(curl -fsS -X PATCH "$CONSOLE/api/v1/notebooks/$notebook_id" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"document":{"nbformat":4,"nbformat_minor":5,"cells":[{"cell_type":"code","source":["print(1)"]}]},"expected_revision":0}')
check "$(jq -e '.revision == 1' <<<"$saved_document" >/dev/null && echo 1 || echo 0)" "the note the console saves is stored" "$saved_document"

trained=$(curl -fsS -X POST "$CONSOLE/api/v1/notebooks/$notebook_id/training" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: e2e-console-train-1' \
  -d '{"metadata":{"name":"experiment"},"spec":{"resources":{"gpu":{"count":1}}}}')
trained_job=$(jq -r .job.id <<<"$trained")
check "$([ -n "$trained_job" ] && [ "$trained_job" != null ] && echo 1 || echo 0)" "the train button's request creates a job" "$trained"

replayed=$(curl -fsS -X POST "$CONSOLE/api/v1/notebooks/$notebook_id/training" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: e2e-console-train-1' -d '{}')
check "$(jq -e --arg id "$trained_job" '.idempotent == true and .job.id == $id' <<<"$replayed" >/dev/null && echo 1 || echo 0)" "a double click reuses the job" "$replayed"

trained_spec=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/jobs/$trained_job")
check "$(jq -e '.spec.spec.entrypoint.command[2] == "sean_runtime.notebook"' <<<"$trained_spec" >/dev/null && echo 1 || echo 0)" "the job runs the notebook with the training runtime" "$trained_spec"
check "$(jq -e --arg id "$notebook_id" '.spec.spec.notebook.id == $id and .spec.spec.notebook.revision == 1' <<<"$trained_spec" >/dev/null && echo 1 || echo 0)" "the job pins the revision the console saved" "$trained_spec"

echo "== the telemetry gateway feeds the console's log view"
ingest=$(curl -fsS -X POST "$CONSOLE/telemetry/internal/v1/telemetry" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"tenant_id":"'"$TENANT"'","job_id":"'"$job_id"'","worker_id":"wrk-e2e","events":[{"sequence":1,"level":"info","message":"e2e worker online","fields":{"host":"wrk-e2e"},"attempt_id":"att-e2e"}]}')
check "$(jq -e '.result.accepted == 1' <<<"$ingest" >/dev/null && echo 1 || echo 0)" "POST /telemetry/internal/v1/telemetry accepts one event" "$ingest"

logs=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/telemetry/v1/jobs/$job_id/logs?since=0")
check "$(jq -e '.events | length >= 1' <<<"$logs" >/dev/null && echo 1 || echo 0)" "GET /telemetry/v1/jobs/{id}/logs replays it" "$logs"
check "$(jq -e 'any(.events[]; .message == "e2e worker online")' <<<"$logs" >/dev/null && echo 1 || echo 0)" "the replayed line keeps its message" "$logs"

stream=$(curl -sS --max-time 2 "${tenant_header[@]}" "$CONSOLE/telemetry/v1/jobs/$job_id/logs/stream?since=0" || true)
check "$(grep -q '^data: ' <<<"$stream" && echo 1 || echo 0)" "GET /telemetry/v1/jobs/{id}/logs/stream streams SSE" "$(head -c 200 <<<"$stream")"

echo "== the console's log view reads the control plane"
appended=$(curl -fsS -X POST "$CONSOLE/api/internal/v1/logs" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"job_id":"'"$job_id"'","attempt_id":"att-e2e","fencing_epoch":1,"entries":[{"sequence":1,"level":"info","message":"console log view online"}]}')
check "$(jq -e '.accepted == 1 or .count == 1 or .items != null' <<<"$appended" >/dev/null && echo 1 || echo 0)" "POST /api/internal/v1/logs accepts one entry" "$appended"
control_logs=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/api/v1/jobs/$job_id/logs")
check "$(jq -e 'any(.items[]; .message == "console log view online")' <<<"$control_logs" >/dev/null && echo 1 || echo 0)" "GET /api/v1/jobs/{id}/logs replays it" "$control_logs"
control_stream=$(curl -sS --max-time 2 "${tenant_header[@]}" "$CONSOLE/api/v1/jobs/$job_id/logs?follow=true" || true)
check "$(grep -q '^data: ' <<<"$control_stream" && echo 1 || echo 0)" "GET /api/v1/jobs/{id}/logs?follow=true streams SSE" "$(head -c 200 <<<"$control_stream")"

metrics=$(curl -fsS "${tenant_header[@]}" -X POST "$CONSOLE/telemetry/internal/v1/metrics" \
  -H 'Content-Type: application/json' \
  -d '{"tenant_id":"'"$TENANT"'","name":"sean_train_loss","value":0.62,"labels":{"job":"'"$job_id"'"}}')
check "$([ -n "$metrics" ] && echo 1 || echo 0)" "POST /telemetry/internal/v1/metrics accepts an observation" "$metrics"
series=$(curl -fsS "${tenant_header[@]}" "$CONSOLE/telemetry/v1/metrics")
check "$(jq -e 'any(.series[]; .name == "sean_train_loss")' <<<"$series" >/dev/null && echo 1 || echo 0)" "GET /telemetry/v1/metrics lists the series" "$series"

echo "== a notebook cell runs from the console through the gateway into the kernel"
created=$(curl -fsS -X POST "$CONSOLE/notebook/v1/notebooks/nb-e2e/sessions" "${tenant_header[@]}" -H "X-Sean-Owner: $OWNER")
session=$(jq -r .session_id <<<"$created")
ticket=$(jq -r .ticket <<<"$created")
check "$([ -n "$session" ] && [ "$session" != null ] && echo 1 || echo 0)" "POST /notebook/v1/notebooks/{id}/sessions creates a session" "$created"

executed=$(curl -fsS -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' \
  -d '{"source":"print(6 * 7)"}')
check "$(jq -e '.status == "ok"' <<<"$executed" >/dev/null && echo 1 || echo 0)" "POST /notebook/v1/sessions/{id}/execute runs the cell" "$executed"
check "$(jq -e '[.outputs[] | select(.text? == "42\n")] | length >= 1' <<<"$executed" >/dev/null && echo 1 || echo 0)" "the cell printed 42 through the real kernel" "$executed"

events=$(curl -sS --max-time 2 "${tenant_header[@]}" -H "Authorization: Bearer $ticket" \
  "$CONSOLE/notebook/v1/sessions/$session/events?since=0" || true)
check "$(grep -q 'execution_finished' <<<"$events" && echo 1 || echo 0)" "GET /notebook/v1/sessions/{id}/events streams the execution" "$(head -c 200 <<<"$events")"

anonymous=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H 'Content-Type: application/json' -d '{"source":"print(1)"}')
check "$([ "$anonymous" = "401" ] || [ "$anonymous" = "403" ] && echo 1 || echo 0)" "a cell without a ticket is refused ($anonymous)" "$anonymous"

echo "== cells share one kernel namespace, and a restart really clears it"
curl -fsS -o /dev/null -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' \
  -d '{"source":"x = 21"}'
shared=$(curl -fsS -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' \
  -d '{"source":"print(x * 2)"}')
check "$(jq -e '[.outputs[] | select(.text? == "42\n")] | length >= 1' <<<"$shared" >/dev/null && echo 1 || echo 0)" "a second cell sees the first cell's variable" "$shared"

restarted=$(curl -fsS -X POST "$CONSOLE/notebook/v1/sessions/$session/restart" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' -d '{}')
check "$(jq -e '.status == "restarted"' <<<"$restarted" >/dev/null && echo 1 || echo 0)" "POST restart answers restarted" "$restarted"

after_restart=$(curl -fsS -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' \
  -d '{"source":"print(x)"}')
check "$(jq -e '.status == "error"' <<<"$after_restart" >/dev/null && echo 1 || echo 0)" "the restart cleared the namespace (x is gone)" "$after_restart"

closed=$(curl -sS -o /dev/null -w '%{http_code}' -X DELETE "$CONSOLE/notebook/v1/sessions/$session" \
  "${tenant_header[@]}" -H "Authorization: Bearer $ticket")
check "$([ "$closed" = "204" ] || [ "$closed" = "200" ] && echo 1 || echo 0)" "DELETE closes the session ($closed)" "$closed"

gone=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$CONSOLE/notebook/v1/sessions/$session/execute" "${tenant_header[@]}" \
  -H "Authorization: Bearer $ticket" -H 'Content-Type: application/json' -d '{"source":"print(1)"}')
check "$([ "$gone" = "404" ] || [ "$gone" = "401" ] || [ "$gone" = "403" ] && echo 1 || echo 0)" "a closed session refuses more cells ($gone)" "$gone"

echo
echo "e2e: ${checks} checks, ${failures} failures"
[ "$failures" -eq 0 ]
