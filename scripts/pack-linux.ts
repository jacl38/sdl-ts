import { execFileSync } from "node:child_process";
import { constants } from "node:fs";
import { access, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const core = join(root, "packages/core");
const manifest: { version: string } = JSON.parse(await readFile(join(core, "package.json"), "utf8"));
const tag = `v${manifest.version}`;
const asset = `sdl-ts-core-${manifest.version}-linux-x64.tgz`;
const output = join(root, "dist/release");
const host = "bin/linux-x64";
const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_REF_TYPE, GITHUB_REF_NAME } = process.env;

if(process.platform !== "linux" || process.arch !== "x64") throw new Error("This package requires a Linux x64 build");
if(GITHUB_REF_TYPE === "tag" && GITHUB_REF_NAME !== tag) {
  throw new Error(`Expected tag ${tag}, got ${GITHUB_REF_NAME}`);
}
if(!GITHUB_SERVER_URL || !GITHUB_REPOSITORY) throw new Error("GitHub repository context is required");

await access(join(core, host, "sdl-ts"), constants.X_OK);
await mkdir(output, { recursive: true });
const stage = await mkdtemp(join(tmpdir(), "sdl-ts-pack-"));
try {
  await Promise.all([
    mkdir(join(stage, "bin")),
    cp(join(core, "cli"), join(stage, "cli"), { recursive: true }),
    cp(join(core, "src"), join(stage, "src"), { recursive: true }),
    copyFile(join(root, "README.md"), join(stage, "README.md")),
    writeFile(join(stage, "package.json"), JSON.stringify({
      ...manifest,
      os: ["linux"],
      cpu: ["x64"],
      releaseAsset: `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/releases/download/${tag}/${asset}`
    }, null, 2) + "\n")
  ]);
  await cp(join(core, host), join(stage, host), { recursive: true });
  execFileSync(process.execPath, ["pm", "pack", "--filename", join(output, asset)], { cwd: stage, stdio: "inherit" });
} finally {
  await rm(stage, { recursive: true, force: true });
}
