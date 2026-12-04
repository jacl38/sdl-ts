#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
  echo "Expected one release tarball" >&2
  exit 1
fi

asset=$(realpath "$1")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
echo '{"private":true}' > package.json
bun add "$asset"
bun run sdl-ts init game
bun -e '
  import { writeFileSync } from "node:fs";
  const { releaseAsset, version } = require("./node_modules/@sdl-ts/core/package.json");
  const manifest = require("./game/package.json");
  const dependency = manifest.dependencies["@sdl-ts/core"];
  if(!dependency || dependency !== releaseAsset || !dependency.endsWith(`/v${version}/sdl-ts-core-${version}-linux-x64.tgz`)) {
    throw new Error(`Unexpected scaffold dependency: ${dependency}`);
  }
  manifest.dependencies["@sdl-ts/core"] = `file:${process.argv[1]}`;
  writeFileSync("game/package.json", JSON.stringify(manifest));
' "$asset"
cd game
bun install
bun run build
test -x dist/sdl-ts
test -s dist/LICENSE.SDL.txt
test -s dist/LICENSE.QuickJS.txt
xvfb-run -a timeout 20s ./dist/sdl-ts --frames 3
