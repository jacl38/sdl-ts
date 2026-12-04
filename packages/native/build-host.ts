import { execFileSync } from "node:child_process";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";

const source = import.meta.dirname;
const build = resolve(source, "build");
const destination = resolve(source, "../core/bin", `${process.platform}-${process.arch}`);

execFileSync("cmake", ["-S", source, "-B", build, "-DCMAKE_BUILD_TYPE=Release"], { stdio: "inherit" });
execFileSync("cmake", [
  "--build", build, "--config", "Release", "--parallel", String(Math.min(8, availableParallelism()))
], { stdio: "inherit" });
execFileSync("cmake", ["--install", build, "--config", "Release", "--prefix", destination], { stdio: "inherit" });
