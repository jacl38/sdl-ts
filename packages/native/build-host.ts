import { execFileSync, spawnSync } from "node:child_process";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";

const source = import.meta.dirname;
const jobs = Math.min(8, availableParallelism());
const hasToolchainOverride = ["CC", "CFLAGS", "LDFLAGS", "CMAKE_GENERATOR", "CMAKE_TOOLCHAIN_FILE"]
  .some(name => process.env[name]);
const useSplitToolchain = process.platform === "linux" && !hasToolchainOverride &&
  canRun("clang") && canRun("gcc") && canRun("ninja");
const build = useSplitToolchain ? resolve(source, "build", "clang-ninja") : resolve(source, "build");
const configureSource = useSplitToolchain ? resolve(source, "cmake", "linux") : source;
const installBuild = useSplitToolchain ? resolve(build, "host") : build;
const destination = resolve(source, "../core/bin", `${process.platform}-${process.arch}`);
const toolchain = useSplitToolchain ? ["-G", "Ninja", `-DSDLTS_SDL_JOBS=${Math.max(1, jobs - 1)}`] : [];
const buildJobs = useSplitToolchain ? Math.min(2, jobs) : jobs;

execFileSync("cmake", [
  "-S", configureSource, "-B", build, "-DCMAKE_BUILD_TYPE=Release", ...toolchain
], { stdio: "inherit" });
execFileSync("cmake", [
  "--build", build, "--config", "Release", "--parallel", String(buildJobs)
], { stdio: "inherit" });
execFileSync("cmake", ["--install", installBuild, "--config", "Release", "--prefix", destination], { stdio: "inherit" });

function canRun(command: string) {
  return spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;
}
