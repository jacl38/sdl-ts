import { constants } from "node:fs";
import { access, copyFile } from "node:fs/promises";
import { resolve } from "node:path";

const binary = process.platform === "win32" ? "sdl-ts.exe" : "sdl-ts";

export async function getNativeHost() {
  const executable = resolve(import.meta.dirname, "../bin", `${process.platform}-${process.arch}`, binary);
  try {
    await access(executable, constants.X_OK);
  } catch (error) {
    throw new Error(`Native host is unavailable at ${executable}. Run bun run build:native in the engine workspace.`, { cause: error });
  }
  return executable;
}

export async function copyNativeHost(executable: string, outDir: string) {
  const destination = resolve(outDir, binary);
  await copyFile(executable, destination);
  console.log(`Copied native host to ${destination}`);
}
