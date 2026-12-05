#!/bin/sh
# Copy the kit (and the anti-slop rules it loads) from this repo into another, then show what changed.
# Usage: tools/baseline/sync.sh <repo-path>
set -eu
target=${1:?usage: tools/baseline/sync.sh <repo-path>}
here=$(cd "$(dirname "$0")/../.." && pwd)
for dir in tools/baseline tools/oxlint/anti-slop; do
  mkdir -p "$target/$dir"
  rsync -a --delete "$here/$dir/" "$target/$dir/"
done
git -C "$target" status --short -- tools/baseline tools/oxlint/anti-slop
cd "$target" && node tools/baseline/check.ts
