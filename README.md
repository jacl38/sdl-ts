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

## Example

[Movement](examples/movement/README.md) shows keyboard movement and dashing in a small 2D scene.
