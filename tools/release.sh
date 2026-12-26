#!/usr/bin/env bash
# Crea en GitHub las releases que falten (desde FROM, de serie 0.11.0: las anteriores se borraron a propósito el 01-12-2026) con sus notas del CHANGELOG y
# el zip de cada versión (tools/package.mjs sobre el commit de esa versión). La etiqueta de la más nueva,
# si falta y es HEAD, la crea la release; las demás tienen que existir. Si la release ya existe
# pero no tiene el zip, lo sube. La más nueva queda como «latest». Lo usa publish.yml («Publicar»).
# Necesita git (historial completo), gh (con GH_TOKEN) y Node 18+.
set -euo pipefail
FROM="${FROM:-0.11.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
OUT="$(mktemp -d)"
newer() { [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$2" ]; }   # $1 >= $2
mapfile -t VERS < <(grep -oE '^## [0-9]+\.[0-9]+\.[0-9]+' CHANGELOG.md | cut -c4- | sort -uV)
LATEST=""; for v in "${VERS[@]}"; do if newer "$v" "$FROM"; then LATEST="$v"; fi; done
[ -n "$LATEST" ] || { echo "No versions from $FROM in CHANGELOG.md"; exit 0; }
CUR=$(grep -oE "Mado\.VERSION = '[^']+'" assets/js/core.js | cut -d"'" -f2)
[ "$CUR" = "$LATEST" ] || { echo "core.js says $CUR but CHANGELOG.md tops at $LATEST"; exit 1; }
# Commit de cada versión: el último antes de que core.js pase a la siguiente (la más nueva: HEAD).
first() { git log --reverse --format=%H -S"Mado.VERSION = '$1'" -- assets/js/core.js | sed -n 1p; }
declare -A SHA; prev=""
for v in "${VERS[@]}"; do
  if ! newer "$v" "$FROM"; then continue; fi
  f=$(first "$v"); [ -n "$f" ] || { echo "No commit found for $v"; exit 1; }
  if [ -n "$prev" ]; then SHA[$prev]=$(git rev-parse "$f^"); fi
  prev="$v"
done
SHA[$prev]=$(git rev-parse HEAD)
# El token de Actions no puede crear etiquetas en commits antiguos (sus workflows son distintos de los
# de main y GitHub pide el permiso «workflows», que ese token no tiene). Así que las etiquetas que
# falten se crean antes, fuera de Actions; aquí solo se comprueba y se explica cómo.
# La más nueva (en HEAD de main) sí puede crearse aquí: la crea la propia release (--target).
missing=(); NEWTAG=""
for v in "${!SHA[@]}"; do
  if ! git ls-remote --exit-code --tags origin "refs/tags/v$v" >/dev/null 2>&1; then
    # La más nueva se etiqueta en HEAD (lleva su código y quizá arreglos posteriores de
    # workflows o herramientas): etiquetar un commit con workflows distintos de main da 403.
    if [ "$v" = "$LATEST" ]; then NEWTAG="$v"; SHA[$v]="$(git rev-parse HEAD)"; else missing+=("$v"); fi
  fi
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "::error::Faltan etiquetas. Créalas y vuelve a lanzar «Publicar»:"
  for v in $(printf '%s\n' "${missing[@]}" | sort -V); do echo "  git tag v$v ${SHA[$v]} && git push origin v$v"; done
  exit 1
fi
for v in "${VERS[@]}"; do
  if ! newer "$v" "$FROM"; then continue; fi
  tag="v$v"; sha="${SHA[$v]}"
  awk -v v="$v" '$0 ~ "^## "v" " {on=1; next} on && /^## / {exit} on' CHANGELOG.md > "$OUT/notes-$v.md"
  rm -rf "$OUT/src" && mkdir -p "$OUT/src"
  if [ "$v" = "$NEWTAG" ]; then
    git archive "$sha" | tar -x -C "$OUT/src"
  else
    have=$(git ls-remote --tags origin "refs/tags/$tag^{}" "refs/tags/$tag" | cut -f1 | head -1)
    [ "$have" = "$sha" ] || echo "::warning::$tag apunta a ${have:0:7}, no a ${sha:0:7} (se usa la etiqueta tal como está)"
    git archive "$tag" | tar -x -C "$OUT/src"
  fi
  MADO_ROOT="$OUT/src" MADO_DIST="$OUT" node tools/package.mjs
  zip="$OUT/mado-$v.zip"
  latest=false; if [ "$v" = "$LATEST" ]; then latest=true; fi
  if gh release view "$tag" >/dev/null 2>&1; then
    # Release creada a mano (p. ej. en la web solo para crear la etiqueta): se completa aquí.
    if ! gh release view "$tag" --json assets --jq '.assets[].name' | grep -qx "mado-$v.zip"; then gh release upload "$tag" "$zip" && echo "$tag: zip added"; fi
    if [ -z "$(gh release view "$tag" --json body --jq '.body' | tr -d '[:space:]')" ]; then gh release edit "$tag" --title "Mado $v" --notes-file "$OUT/notes-$v.md" && echo "$tag: notes added"; fi
    if [ "$latest" = true ]; then gh release edit "$tag" --latest >/dev/null; fi
    echo "$tag: ok"
  else
    if [ "$v" = "$NEWTAG" ]; then
      gh release create "$tag" "$zip" --target "$sha" --title "Mado $v" --notes-file "$OUT/notes-$v.md" --latest="$latest"
    else
      gh release create "$tag" "$zip" --verify-tag --title "Mado $v" --notes-file "$OUT/notes-$v.md" --latest="$latest"
    fi
    echo "$tag: created"
  fi
done
