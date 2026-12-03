#!/usr/bin/env bash
# Creates the two arm repos as independent git repos and plants the identical spec in each.
set -euo pipefail
LAB="$(cd "$(dirname "$0")" && pwd)"
for arm in a b; do
  dir="$LAB/../sim-arm-$arm"
  if [ -e "$dir" ]; then echo "exists, skipping: $dir"; continue; fi
  mkdir -p "$dir"
  cp "$LAB/SPEC.md" "$dir/SPEC.md"
  git -C "$dir" init -q
  git -C "$dir" add SPEC.md
  git -C "$dir" -c user.name=lab -c user.email=lab@local commit -qm "spec"
  echo "created $dir"
done
echo
echo "spec hashes (must match):"
shasum -a 256 "$LAB/../sim-arm-a/SPEC.md" "$LAB/../sim-arm-b/SPEC.md"
