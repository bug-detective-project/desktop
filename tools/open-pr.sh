#!/usr/bin/env bash
# Opens (or updates) a pull request into main.
#
#   desktop/tools/open-pr.sh --title "<type>(<scope>): <subject>" --body-file <file> [--skip-real-runtime]
#
# The script first runs tools/test-pr.sh (pnpm run test:pr): the real-runtime suite on the Windows
# side, the one suite the CI cannot run; nothing is pushed unless it passes. Everything else is the
# pipeline's (pnpm run test:ci, .github/workflows/ci.yml) and is never run here.
# --skip-real-runtime is for a pull request the suite cannot speak to: the body must say why, in a
# line starting with "Real-runtime skipped:". Never for a version tagged for players.
# When the branch already has an open pull request, the script pushes and comments the result on it
# instead of creating another.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
logs="$here/pr-gate"
stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)

branch=$(git -C "$here" branch --show-current)
if [ "$branch" = "main" ] || [ -z "$branch" ]; then
  echo "Open the pull request from a work branch, not from main." >&2
  exit 1
fi
if [ -n "$(git -C "$here" status --porcelain)" ]; then
  echo "Commit or discard the working tree changes first." >&2
  exit 1
fi

title=""
body_file=""
real_runtime=true
while [ $# -gt 0 ]; do
  case $1 in
    --title) title=$2; shift 2 ;;
    --body-file) body_file=$2; shift 2 ;;
    --skip-real-runtime) real_runtime=false; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done
if [ -z "$title" ] || [ -z "$body_file" ]; then
  echo "Usage: tools/open-pr.sh --title <title> --body-file <file> [--skip-real-runtime]" >&2
  exit 1
fi
if ! $real_runtime && ! grep -qE '^Real-runtime skipped: .+' "$body_file"; then
  echo '--skip-real-runtime needs a line starting with "Real-runtime skipped:" in the body.' >&2
  exit 1
fi

if $real_runtime; then
  "$here/tools/test-pr.sh"
  rr_summary=$(grep -E '^\s+[0-9]+ passed' "$logs/real-runtime.log" | tail -n 1 | xargs)
  gate="Pull request gate (tools/open-pr.sh) on $stamp: real-runtime suite $rr_summary; the CI runs the unit, stories, integration and e2e suites."
else
  gate="Pull request gate (tools/open-pr.sh) on $stamp: real-runtime suite skipped, see the reason above; the CI runs the unit, stories, integration and e2e suites."
fi
echo "$gate"

git -C "$here" push -u origin "$branch"
existing=$(gh pr list --head "$branch" --state open --json number --jq '.[0].number')
if [ -n "$existing" ]; then
  gh pr comment "$existing" --body "$gate"
  echo "Updated pull request #$existing"
else
  gh pr create --base main --head "$branch" --title "$title" --body "$(cat "$body_file"; printf '\n%s\n' "$gate")"
fi
