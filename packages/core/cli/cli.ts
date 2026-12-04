#!/usr/bin/env node
import { command, option, positional, run, string, subcommands } from "cmd-ts";
import { develop } from "./development.ts";
import { copyNativeHost, getNativeHost } from "./native.ts";
import { loadProject } from "./project.ts";
import { scaffold } from "./scaffold.ts";

const config = option({
  type: string,
  long: "config",
  short: "c",
  description: "Path to the game's TypeScript config",
  defaultValue: () => "sdl.config.ts"
});

const cli = subcommands({
  name: "sdl-ts",
  description: "Build and run SDL TypeScript games",
  cmds: {
    init: command({
      name: "init",
      description: "Scaffold a game in a new directory",
      args: { directory: positional({ displayName: "directory" }) },
      handler: ({ directory }) => scaffold(directory)
    }),
    dev: command({
      name: "dev",
      description: "Run the game and restart it when scripts change",
      args: { config },
      async handler({ config }) {
        const project = await loadProject(config);
        await develop({ ...project, executable: await getNativeHost() });
      }
    }),
    build: command({
      name: "build",
      description: "Bundle the game and copy its native host into the output directory",
      args: { config },
      async handler({ config }) {
        const project = await loadProject(config);
        const executable = await getNativeHost();
        await project.bundle();
        await copyNativeHost(executable, project.outDir);
      }
    }),
    bundle: command({
      name: "bundle",
      description: "Bundle game scripts for QuickJS",
      args: { config },
      async handler({ config }) {
        await (await loadProject(config)).bundle();
      }
    })
  }
});

try {
  const args = process.argv.slice(2);
  const result = await run(cli, args.length ? args : ["--help"]);
  await result.value;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
