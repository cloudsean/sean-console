#!/usr/bin/env bash
# Serves the production build and checks that the shell and its bundle are
# actually reachable. Run after `npm run build`; exits non-zero on the first
# check that fails, so CI and a human see the same verdict.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SMOKE_PORT="${SMOKE_PORT:-4173}"
BASE="http://127.0.0.1:${SMOKE_PORT}"
FAILURES=0

if [[ ! -f "${ROOT}/dist/index.html" ]]; then
  echo "dist/index.html is missing; run npm run build first" >&2
  exit 1
fi

check() {
  local name="$1" url="$2" expect="$3"
  local body status
  body="$(curl -fsS -o - -w '\n%{http_code}' "${url}" 2>/dev/null || true)"
  status="$(tail -n1 <<<"${body}")"
  body="$(sed '$d' <<<"${body}")"
  if [[ "${status}" != "200" ]] || ! grep -q -e "${expect}" <<<"${body}"; then
    echo "FAIL ${name}: status=${status} expected=${expect}"
    FAILURES=$((FAILURES + 1))
    return
  fi
  echo "ok   ${name}"
}

LOG="${TMPDIR:-/tmp}/sean-console-preview.log"
node "${ROOT}/node_modules/vite/bin/vite.js" preview --host 127.0.0.1 --port "${SMOKE_PORT}" --strictPort >"${LOG}" 2>&1 &
PREVIEW_PID=$!
trap 'kill "${PREVIEW_PID}" 2>/dev/null || true' EXIT

started=0
for _ in $(seq 1 150); do
  if curl -fsS -o /dev/null "${BASE}/" 2>/dev/null; then started=1; break; fi
  sleep 0.2
done
if [ "${started}" = "0" ]; then
  echo "the preview server never answered on ${BASE}; its log follows" >&2
  cat "${LOG}" >&2 || true
  exit 1
fi

check "serves the shell" "${BASE}/" '<div id="root">'
check "references the bundle" "${BASE}/" '/assets/index-'

ASSET="$(grep -o '/assets/index-[A-Za-z0-9_-]*\.js' "${ROOT}/dist/index.html" | head -n1)"
check "serves the bundle" "${BASE}${ASSET}" 'Cloud overview'
CSS="$(grep -o '/assets/index-[A-Za-z0-9_-]*\.css' "${ROOT}/dist/index.html" | head -n1)"
check "serves the stylesheet" "${BASE}${CSS}" '--font-mono'

if [[ "${FAILURES}" -ne 0 ]]; then
  echo "${FAILURES} smoke check(s) failed" >&2
  exit 1
fi
echo "smoke: all checks passed"
