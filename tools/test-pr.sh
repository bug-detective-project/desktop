#!/usr/bin/env bash
# The one test run made on a developer's computer before a pull request (pnpm run test:pr): the
# real-runtime suite on the Windows side (Docker Desktop, VS Code, the Windows toolchain), the only
# suite the CI cannot run. It plays the whole game loop through the real UI, in about 5 minutes.
#
# Everything else is the pipeline's (pnpm run test:ci and the checks of .github/workflows/ci.yml:
# unit tests, stories, integration tests on real Docker, e2e tests under Xvfb, type check, lint and
# format) and is never run here to open a pull request.
#
# tools/open-pr.sh calls this script and pushes only when it passes. Logs stay in pr-gate/
# (git-ignored; never under test-results/, which Playwright empties when a suite starts). Set
# BUGDETECTIVE_INSTALLED_EXE on the Windows side (BD_WIN_ENV='BUGDETECTIVE_INSTALLED_EXE=...') to
# include the installed-app spec.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
logs="$here/pr-gate"
mkdir -p "$logs"

run_gate() {
  local name=$1
  shift
  echo "== $name ($(date -u +%H:%M:%S))"
  if "$here/tools/win.sh" "$@" > "$logs/$name.log" 2>&1; then
    echo "   passed; log: pr-gate/$name.log"
  else
    echo "   FAILED; log: pr-gate/$name.log" >&2
    tail -n 40 "$logs/$name.log" >&2
    exit 1
  fi
}

"$here/tools/sync-windows.sh"
run_gate install pnpm install --frozen-lockfile
run_gate real-runtime pnpm run test:real-runtime
