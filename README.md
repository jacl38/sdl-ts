# SDL TypeScript Engine

An entity-component-system (ECS) game engine with TypeScript scripting and an SDL backend.

## Engine workspaces

- [Core](packages/core) provides the ECS, scripting APIs, engine modules, and CLI.
- [Native](packages/native) builds the SDL host that runs games.

## Build

```sh
bun install
bun run build:native
```

On Linux with Clang, GCC, and Ninja available, the native build compiles SDL and the host with Clang and QuickJS with GCC. CMake selects the toolchain as usual when any of those tools is missing or when you set `CC`, `CFLAGS`, `LDFLAGS`, `CMAKE_GENERATOR`, or `CMAKE_TOOLCHAIN_FILE`.

## Example

[Movement](examples/movement/README.md) shows keyboard movement and dashing in a small 2D scene.
