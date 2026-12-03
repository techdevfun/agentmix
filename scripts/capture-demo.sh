#!/usr/bin/env bash
# Capture the demo transcript from the REAL CLI (no hand-edited output).
# Runs from inside a scratch dir with relative paths, so the transcript
# never contains the builder's absolute paths. The measured repo is a
# real public repo (nuwave/lighthouse), cloned read-only; the tool only
# reads its git log and never runs its code.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRATCH=/tmp/agentmix-demo
BIN="$SCRATCH/bin"
rm -rf "$SCRATCH"
mkdir -p "$BIN" "$ROOT/demo"
ln -sf "$ROOT/dist/cli.js" "$BIN/agentmix"
chmod +x "$ROOT/dist/cli.js"
if [ ! -d /tmp/agentmix-live/lighthouse ]; then
  git clone -q --no-checkout https://github.com/nuwave/lighthouse.git /tmp/agentmix-live/lighthouse
fi
cp -r /tmp/agentmix-live/lighthouse "$SCRATCH/lighthouse"
export PATH="$BIN:$PATH"

OUT="$ROOT/demo/transcript.txt"
cd "$SCRATCH"
{
  echo "# agentmix demo - real CLI output"
  echo "# (measure nuwave/lighthouse, a real public repo, since 2026-11-01;"
  echo "#  init -> measure -> check gate fail -> explain classification)"
  echo ""
  echo "$ agentmix init demo-mix"
  agentmix init demo-mix
  echo ""
  echo "$ cd demo-mix"
  cd demo-mix
  echo ""
  echo "$ agentmix measure ../lighthouse --since 2026-11-01"
  agentmix measure ../lighthouse --since 2026-11-01
  echo ""
  echo "$ agentmix measure ../lighthouse --since 2026-11-01 --json > measure.json"
  agentmix measure ../lighthouse --since 2026-11-01 --json > measure.json
  echo ""
  echo "$ agentmix check --measure measure.json"
  agentmix check --measure measure.json || echo "exit: $?"
  echo ""
  echo "$ agentmix explain classification"
  agentmix explain classification
} > "$OUT" 2>&1

echo "transcript written: $OUT ($(wc -l < "$OUT") lines)"
