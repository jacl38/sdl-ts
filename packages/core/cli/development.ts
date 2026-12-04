import { watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { resolve, sep } from "node:path";
import { launch } from "./process.ts";

type Options = {
  readonly directories: string[],
  readonly executable: string,
  readonly destination: string,
  readonly root: string,
  readonly bundle: () => Promise<void>
};

export async function develop(options: Options) {
  const watchers: FSWatcher[] = [];
  let child: ReturnType<typeof launch> | undefined;
  let building: Promise<void> | undefined;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let closing = false;
  let resolveStop!: () => void;
  const stopped = new Promise<void>(resolve => { resolveStop = resolve; });

  async function stopGame() {
    const running = child;
    child = undefined;
    if(!running || running.child.exitCode !== null || running.child.signalCode !== null) return;
    running.child.kill("SIGTERM");
    const timeout = setTimeout(() => running.child.kill("SIGKILL"), 2000);
    try {
      await running.exited;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function rebuild() {
    while(dirty && !closing) {
      dirty = false;
      try {
        await options.bundle();
        if(closing || dirty) continue;
        await stopGame();
        if(closing || dirty) continue;

        const running = launch(options.executable, ["--bundle", options.destination], options.root);
        child = running;
        console.log(`Started game (PID ${running.child.pid})`);
        void running.exited.then(status => {
          if(child === running && status) console.error(`Game exited with status ${status}. Watching for changes.`);
        }).catch(error => {
          if(child === running) child = undefined;
          console.error(error);
        });
      } catch (error) {
        console.error(error);
      }
    }
  }

  function startBuild() {
    if(building) return;
    building = rebuild().finally(() => { building = undefined; });
  }

  function changed() {
    dirty = true;
    clearTimeout(scheduled);
    scheduled = setTimeout(startBuild, 75);
  }

  function stop() {
    closing = true;
    resolveStop();
  }

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    for(const directory of new Set(options.directories)) {
      const watcher = watch(directory, { recursive: true }, (_event, filename) => {
        if(filename) {
          const path = resolve(directory, filename);
          if(path === options.destination || path === `${options.destination}.${process.pid}.tmp` ||
            path.split(sep).some(segment => segment === "node_modules" || segment === ".git")) return;
        }
        changed();
      });
      watchers.push(watcher);
      watcher.on("error", error => {
        console.error(error);
        process.exitCode = 1;
        stop();
      });
    }
    dirty = true;
    startBuild();
    await stopped;
  } finally {
    closing = true;
    clearTimeout(scheduled);
    for(const watcher of watchers) watcher.close();
    await building;
    await stopGame();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
