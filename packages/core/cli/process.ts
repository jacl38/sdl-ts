import { spawn } from "node:child_process";

export function launch(executable: string, args: string[], cwd?: string) {
  const child = spawn(executable, args, { stdio: "inherit", cwd });
  const exited = new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });
  return { child, exited };
}
