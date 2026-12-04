import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const manifestPath = "packages/core/package.json";

function read(command: string, ...args: string[]) {
  return execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}

function run(command: string, ...args: string[]) {
  execFileSync(command, args, { cwd: root, stdio: "inherit" });
}

function nextVersion(version: string, increment: string) {
  if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected a major.minor.patch version, got ${version}`);
  }
  const [major, minor, patch] = version.split(".").map(BigInt);
  switch(increment) {
    case "major": return `${major + 1n}.0.0`;
    case "minor": return `${major}.${minor + 1n}.0`;
    default: return `${major}.${minor}.${patch + 1n}`;
  }
}

function bumpPackageVersion(previous: string, version: string) {
  const manifest = resolve(root, manifestPath);
  const lockfile = resolve(root, "bun.lock");
  const lock = readFileSync(lockfile, "utf8");
  // Bun install preserves the existing workspace version in its text lockfile.
  const workspaceVersion = /("packages\/core":\s*\{\s*"name":\s*"@sdl-ts\/core",\s*"version":\s*")([^"]+)(")/;
  if(lock.match(workspaceVersion)?.[2] !== previous) {
    throw new Error("The @sdl-ts/core lockfile version does not match its package.json");
  }
  const original = readFileSync(manifest, "utf8");
  try {
    writeFileSync(manifest, original.replace(/("version":\s*")[^"]+(")/, (_, start, end) => `${start}${version}${end}`));
    writeFileSync(lockfile, lock.replace(workspaceVersion, (_, start, _previous, end) => `${start}${version}${end}`));
    run(process.execPath, "install", "--frozen-lockfile", "--lockfile-only");
  } catch (error) {
    writeFileSync(manifest, original);
    writeFileSync(lockfile, lock);
    throw error;
  }
}

async function waitForRun(repo: string, tag: string, sha: string) {
  const deadline = Date.now() + 180_000;
  while(Date.now() < deadline) {
    const runs: Array<{ databaseId: number, headBranch: string }> = JSON.parse(read(
      "gh", "run", "list", "--repo", repo, "--workflow", "release.yml", "--event", "push",
      "--commit", sha, "--json", "databaseId,headBranch"
    ));
    const release = runs.find(run => run.headBranch === tag);
    if(release) {
      run("gh", "run", "watch", String(release.databaseId), "--repo", repo, "--exit-status");
      return;
    }
    await setTimeout(3000);
  }
  throw new Error(`GitHub did not start a release workflow for ${tag}`);
}

async function release() {
  const [increment] = process.argv.slice(2);
  if(process.argv.length !== 3 || !["major", "minor", "patch"].includes(increment)) {
    throw new Error("Usage: bun release <major|minor|patch>");
  }
  if(read("git", "status", "--porcelain")) throw new Error("Commit or stash your changes before releasing");
  const branch = read("git", "branch", "--show-current");
  const repo: { nameWithOwner: string, defaultBranchRef: { name: string } } = JSON.parse(
    read("gh", "repo", "view", "--json", "nameWithOwner,defaultBranchRef")
  );
  if(!branch || branch !== repo.defaultBranchRef.name) throw new Error("Release from the default branch");
  run("git", "fetch", "origin", branch);
  run("git", "merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD");

  const path = resolve(root, manifestPath);
  const manifest: { version: string } = JSON.parse(readFileSync(path, "utf8"));
  const version = nextVersion(manifest.version, increment);
  const tag = `v${version}`;
  if(read("git", "tag", "--list", tag) || read("git", "ls-remote", "--tags", "origin", `refs/tags/${tag}`)) {
    throw new Error(`Tag ${tag} already exists`);
  }

  bumpPackageVersion(manifest.version, version);
  run("git", "add", "--", manifestPath, "bun.lock");
  run("git", "commit", "-m", `Release ${tag}`, "--", manifestPath, "bun.lock");
  run("git", "tag", "-a", tag, "-m", `Release ${tag}`);
  try {
    run("git", "push", "--atomic", "origin", `HEAD:refs/heads/${branch}`, `refs/tags/${tag}`);
  } catch (error) {
    throw new Error(`Push failed. Retry the existing release with git push --atomic origin ${branch} ${tag}`, { cause: error });
  }

  const sha = read("git", "rev-parse", "HEAD");
  try {
    await waitForRun(repo.nameWithOwner, tag, sha);
    const result: { url: string } = JSON.parse(read(
      "gh", "release", "view", tag, "--repo", repo.nameWithOwner, "--json", "url"
    ));
    console.log(`Draft release: ${result.url}`);
  } catch (error) {
    throw new Error(`${tag} is already pushed. Check or rerun the Release workflow for that tag before bumping again.`, { cause: error });
  }
}

try {
  await release();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
