# SDL TypeScript Engine

An entity-component-system (ECS) game engine with TypeScript scripting and an SDL backend.

## Install on Linux

Release packages target x86-64 Linux with glibc 2.39 or later. Install Bun, then copy the URL of the `sdl-ts-core-<version>-linux-x64.tgz` asset from [GitHub Releases](https://github.com/jacl38/sdl-ts/releases).

```sh
mkdir sdl-projects
cd sdl-projects
bun init -y
bun add "<release-asset-url>"
bun run sdl-ts init my-game
cd my-game
bun install
bun run dev
```

`bun run build` creates `dist/sdl-ts` and `dist/game.js`. Keep them together and run `./dist/sdl-ts` from a graphical session with a Vulkan driver.

## Engine workspaces

- [Core](packages/core) provides the ECS, scripting APIs, engine modules, and CLI.
- [Native](packages/native) builds the SDL host that runs games.

## Build

```sh
bun install
bun run build:native
```

On Linux with Clang, GCC, and Ninja available, the native build compiles SDL and the host with Clang and QuickJS with GCC. CMake selects the toolchain as usual when any of those tools is missing or when you set `CC`, `CFLAGS`, `LDFLAGS`, `CMAKE_GENERATOR`, or `CMAKE_TOOLCHAIN_FILE`.

## Release

From a clean checkout of the default branch with Git and GitHub CLI authenticated for `origin`, run `bun release patch`, `bun release minor`, or `bun release major`. The command bumps `@sdl-ts/core`, updates the lockfile, pushes the release commit and tag together, and waits for the workflow to return a draft release URL. Publish the draft in GitHub when the notes and asset are ready to share.

To test the workflow and its install without creating a release, run:

```sh
act workflow_dispatch -W .github/workflows/release.yml \
  -P ubuntu-24.04=catthehacker/ubuntu:act-24.04 \
  --container-architecture linux/amd64 --artifact-server-path /tmp/sdl-ts-artifacts
```

The workflow installs the tarball into a fresh project, scaffolds and builds a game, and runs three frames under Xvfb. If a tagged build fails on GitHub, rerun that workflow from the Actions tab using the existing tag.

## Example

[Movement](examples/movement/README.md) shows keyboard movement and dashing in a small 2D scene.
