import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bundleScripts } from "./bundle.ts";
import type { ProjectConfig } from "./config.ts";

export async function loadProject(configPath: string) {
  const path = resolve(configPath);
  const root = dirname(path);
  const { default: config }: { default: ProjectConfig } = await import(pathToFileURL(path).href);
  if(typeof config?.entry !== "string" || !Array.isArray(config.watch) ||
    config.watch.some(directory => typeof directory !== "string") ||
    (config.outDir !== undefined && typeof config.outDir !== "string")) {
    throw new Error("Configure a TypeScript entry and a list of source directories to watch");
  }
  const entry = resolve(root, config.entry);
  const outDir = resolve(root, config.outDir ?? "dist");
  const destination = resolve(outDir, "game.js");
  const directories = config.watch.map(directory => resolve(root, directory));

  return { root, outDir, destination, directories, bundle };

  async function bundle() {
    await bundleScripts(entry, destination);
    console.log(`Bundled ${destination}`);
  }
}
