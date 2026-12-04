import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

export async function scaffold(directory: string) {
  const root = resolve(directory);
  const core = resolve(import.meta.dirname, "..");
  const installed: { releaseAsset?: string } = JSON.parse(await readFile(join(core, "package.json"), "utf8"));
  const dependency = installed.releaseAsset ?? `file:${relative(root, core).split(sep).join("/")}`;
  await mkdir(root);
  await mkdir(join(root, "src"));

  const manifest = {
    name: "sdl-game",
    private: true,
    type: "module",
    scripts: { dev: "sdl-ts dev", build: "sdl-ts build" },
    dependencies: { "@sdl-ts/core": dependency }
  };
  await Promise.all([
    writeFile(join(root, "package.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" }),
    writeFile(join(root, "sdl.config.ts"), config, { flag: "wx" }),
    writeFile(join(root, "src/game.ts"), game, { flag: "wx" }),
    writeFile(join(root, ".gitignore"), "node_modules/\ndist/\n", { flag: "wx" })
  ]);
  console.log(`Created ${root}. Install dependencies there, then run the dev script.`);
}

const config = `import type { ProjectConfig } from "@sdl-ts/core/config";

export default {
  entry: "src/game.ts",
  watch: ["src"]
} satisfies ProjectConfig;
`;

const game = `import { createGame, system } from "@sdl-ts/core";
import { Graphics, Renderer2D } from "@sdl-ts/core/2d";

export default createGame()
  .use(Renderer2D)
  .addSystem("render", system({ graphics: Graphics }, (_ctx, { graphics }) => {
    graphics.clear(0x101827ff);
  }));
`;
