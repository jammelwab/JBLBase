#!/usr/bin/env bash
# Linux has no bundled engines in the installers (scripts/prepare-engines.mjs
# only knows Windows and macOS). For the click tests the app gets the same
# two as there: Stockfish 19 (release binary) and Patricia 5.1 (built from the
# unmodified source, as in .github/workflows/engines.yml), with the manifest
# the app reads on its first start (src-tauri/src/bundled_engines.rs).
# Run before building the app, from the repository root.
set -euo pipefail
out=src-tauri/resources/engines
work=$(mktemp -d)
mkdir -p "$out/stockfish-19" "$out/patricia-5.1"

curl -fsSL -o "$work/sf.tar.gz" \
  https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-linux-x86-64-universal.tar.gz
tar -xzf "$work/sf.tar.gz" -C "$work"
cp "$work/stockfish/stockfish-linux-x86-64-universal" "$out/stockfish-19/stockfish"

git clone -q https://github.com/Adam-Kulju/Patricia.git "$work/patricia"
git -C "$work/patricia" checkout -q 5.1
(cd "$work/patricia/engine" && clang++ src/patricia.cpp src/fathom/src/tbprobe.c \
  -O3 -march=x86-64-v2 -std=c++20 -ffast-math -pthread -o patricia)
cp "$work/patricia/engine/patricia" "$out/patricia-5.1/patricia"

cat > "$out/engines.json" <<'JSON'
[
  { "id": "stockfish-19", "name": "Stockfish", "version": "19", "file": "stockfish-19/stockfish" },
  { "id": "patricia-5.1", "name": "Patricia", "version": "5.1", "file": "patricia-5.1/patricia" }
]
JSON
chmod +x "$out/stockfish-19/stockfish" "$out/patricia-5.1/patricia"
echo "Engines for the click tests:"; ls -la "$out"/*/
