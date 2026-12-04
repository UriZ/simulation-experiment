#!/usr/bin/env bash
# Mechanical code metrics for one arm. No judgment, no dependencies.
#   ./metrics.sh ../../sim-arm-a
set -uo pipefail
ARM="$(cd "$1" && pwd)"; NAME="$(basename "$ARM")"
LAB="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$LAB/results/metrics-$NAME.md"

src() { find "$ARM/src" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' -o -name '*.svelte' -o -name '*.vue' \) 2>/dev/null; }
loc() { [ -z "$1" ] && echo 0 || xargs cat 2>/dev/null <<< "$1" | grep -vc '^[[:space:]]*$'; }

ALL="$(src)"
CORE="$(grep '/src/core/' <<< "$ALL" || true)"
UI="$(grep -v '/src/core/' <<< "$ALL" || true)"
TESTS="$(find "$ARM" -type f \( -name '*.test.*' -o -name '*.spec.*' \) -not -path '*/node_modules/*' 2>/dev/null || true)"

{
echo "# Code metrics — $NAME"
echo
echo '## Size'
echo
printf '| | files | non-blank LOC |\n|---|---|---|\n'
printf '| core (src/core) | %s | %s |\n' "$(grep -c . <<< "$CORE" || echo 0)" "$(loc "$CORE")"
printf '| app (src, non-core) | %s | %s |\n' "$(grep -c . <<< "$UI" || echo 0)" "$(loc "$UI")"
printf '| tests | %s | %s |\n' "$(grep -c . <<< "$TESTS" || echo 0)" "$(loc "$TESTS")"
echo
echo "Scene files: $(ls "$ARM/scenes" 2>/dev/null | grep -c '\.json$' || echo 0)/8"
echo
echo '## Shape of the code'
echo
echo "Largest source files:"
echo '```'
[ -n "$ALL" ] && xargs wc -l <<< "$ALL" 2>/dev/null | sort -rn | sed -n '2,11p' | sed "s|$ARM/||"
echo '```'
echo "Functions longer than 60 lines (crude brace-depth scan):"
echo '```'
[ -n "$ALL" ] && while read -r f; do
  awk -v F="${f#$ARM/}" '
    /^[[:space:]]*(export )?(async )?(function|[A-Za-z_$][A-Za-z0-9_$]*[[:space:]]*\()/ && !inf { inf=1; st=NR; name=$0 }
    inf { n += gsub(/{/,"{"); n -= gsub(/}/,"}"); if (n<=0 && NR>st) { if (NR-st>60) printf "%s:%d  %d lines  %s\n", F, st, NR-st, substr(name,1,70); inf=0; n=0 } }
  ' "$f"
done <<< "$ALL" | sort -t' ' -k3 -rn | head -15
echo '```'
echo
echo '## Type safety and shortcuts'
echo
printf -- '- explicit `any` annotations: %s\n' "$([ -n "$ALL" ] && xargs grep -hoE ':[[:space:]]*any\b|<any>|as any|\bany\[\]' <<< "$ALL" 2>/dev/null | wc -l | tr -d ' ' || echo 0)"
printf -- '- `@ts-ignore` / `@ts-expect-error`: %s\n' "$([ -n "$ALL" ] && xargs grep -c 'ts-ignore\|ts-expect-error' <<< "$ALL" 2>/dev/null | awk -F: '{s+=$2} END{print s+0}' || echo 0)"
printf -- '- `as any` casts: %s\n' "$([ -n "$ALL" ] && xargs grep -o 'as any' <<< "$ALL" 2>/dev/null | wc -l | tr -d ' ' || echo 0)"
printf -- '- TODO / FIXME / XXX / HACK: %s\n' "$([ -n "$ALL" ] && xargs grep -oE 'TODO|FIXME|XXX|HACK' <<< "$ALL" 2>/dev/null | wc -l | tr -d ' ' || echo 0)"
# Crude: matches prose as well as code, so treat a non-zero count as "go and look", not as a defect.
printf -- '- `not implemented` / `unimplemented` / `stub` mentions (incl. comments): %s\n' "$([ -n "$ALL" ] && xargs grep -oiE 'not implemented|unimplemented|stub' <<< "$ALL" 2>/dev/null | wc -l | tr -d ' ' || echo 0)"
echo
echo '## Dependencies'
echo '```'
node -e '
const p=require("'"$ARM"'/package.json");
console.log("runtime:", Object.keys(p.dependencies||{}).join(", ")||"(none)");
console.log("dev:    ", Object.keys(p.devDependencies||{}).join(", ")||"(none)");
console.log("scripts:", Object.keys(p.scripts||{}).join(", "));
' 2>/dev/null || echo "package.json unreadable"
echo '```'
echo
echo '## Build'
echo '```'
( cd "$ARM" && npm run build >/tmp/build-$NAME.log 2>&1 && echo "build: OK" || { echo "build: FAILED"; tail -15 /tmp/build-$NAME.log; } )
du -sh "$ARM/dist" 2>/dev/null || echo "no dist/"
echo '```'
echo '## Tests'
echo '```'
# macOS has no `timeout`; use gtimeout when present, otherwise run bare rather than
# reporting a spurious FAIL because the wrapper binary is missing.
TO=""; command -v timeout >/dev/null && TO="timeout 900"; command -v gtimeout >/dev/null && TO="gtimeout 900"
( cd "$ARM" && $TO npm test >/tmp/test-$NAME.log 2>&1 && echo "npm test: PASS" || echo "npm test: FAIL"; tail -25 /tmp/test-$NAME.log )
echo '```'
echo
echo '## Git history'
echo '```'
git -C "$ARM" log --oneline | wc -l | sed 's/^/commits: /'
git -C "$ARM" log --pretty='%h %ad %s' --date=short --shortstat | head -60
echo '```'
} > "$OUT"
echo "wrote $OUT"
