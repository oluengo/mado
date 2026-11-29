#!/usr/bin/env bash
# Crea en GitHub las releases que falten (desde FROM, de serie 0.8.0) con sus notas del CHANGELOG y
# el zip de cada versión (tools/package.mjs sobre el commit de esa versión). Si la release ya existe
# pero no tiene el zip, lo sube. La más nueva queda como «latest». Lo usa publish.yml («Publicar»).
# Necesita git (historial completo), gh (con GH_TOKEN) y Node 18+.
set -euo pipefail
FROM="${FROM:-0.8.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
OUT="$(mktemp -d)"
newer() { [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$2" ]; }   # $1 >= $2
mapfile -t VERS < <(grep -oE '^## [0-9]+\.[0-9]+\.[0-9]+' CHANGELOG.md | cut -c4- | sort -uV)
LATEST=""; for v in "${VERS[@]}"; do if newer "$v" "$FROM"; then LATEST="$v"; fi; done
[ -n "$LATEST" ] || { echo "No versions from $FROM in CHANGELOG.md"; exit 0; }
CUR=$(grep -oE "Mado\.VERSION = '[^']+'" assets/js/core.js | cut -d"'" -f2)
[ "$CUR" = "$LATEST" ] || { echo "core.js says $CUR but CHANGELOG.md tops at $LATEST"; exit 1; }
for v in "${VERS[@]}"; do
  newer "$v" "$FROM" || continue
  tag="v$v"
  # Commit de la versión: el primero en el que core.js dice esa versión.
  sha=$(git log --reverse --format=%H -S"Mado.VERSION = '$v'" -- assets/js/core.js | sed -n 1p)
  [ -n "$sha" ] || { echo "No commit found for $v"; exit 1; }
  awk -v v="$v" '$0 ~ "^## "v" " {on=1; next} on && /^## / {exit} on' CHANGELOG.md > "$OUT/notes-$v.md"
  rm -rf "$OUT/src" && mkdir -p "$OUT/src" && git archive "$sha" | tar -x -C "$OUT/src"
  MADO_ROOT="$OUT/src" MADO_DIST="$OUT" node tools/package.mjs
  zip="$OUT/mado-$v.zip"
  latest=false; if [ "$v" = "$LATEST" ]; then latest=true; fi
  if gh release view "$tag" >/dev/null 2>&1; then
    if gh release view "$tag" --json assets --jq '.assets[].name' | grep -qx "mado-$v.zip"; then echo "$tag: ok"; else gh release upload "$tag" "$zip" && echo "$tag: zip added"; fi
  else
    gh release create "$tag" "$zip" --target "$sha" --title "Mado $v" --notes-file "$OUT/notes-$v.md" --latest="$latest"
    echo "$tag: created"
  fi
done
