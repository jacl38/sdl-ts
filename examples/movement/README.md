# Movement example

A small 2D scene demonstrating keyboard movement and a dash.

From the repository root, install dependencies, build the native host, and start the example:

```sh
bun install
bun run build:native
cd examples/movement
bunx --bun --no-install sdl-ts dev
```

Use WASD or the arrow keys to move, Space to dash, and Escape to close the window.
