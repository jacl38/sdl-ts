import { build } from "esbuild";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export async function bundleScripts(entry: string, destination: string) {
  const { outputFiles } = await build({
    entryPoints: [resolve(import.meta.dirname, "entry.ts")],
    outfile: destination,
    bundle: true,
    platform: "neutral",
    mainFields: ["module", "main"],
    target: "es2022",
    format: "iife",
    write: false,
    plugins: [{
      name: "sdl-ts-game-entry",
      setup(build) {
        build.onResolve({ filter: /^sdl-ts:game$/ }, () => ({ path: entry }));
      }
    }]
  });
  const [script] = outputFiles;
  if(outputFiles.length !== 1 || script.path !== destination) {
    throw new Error("The game entry must build into a single script");
  }

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, script.contents);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}
