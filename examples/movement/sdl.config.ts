import { defineConfig } from "@sdl-ts/core/config";

export default defineConfig({
  entry: "src/game.ts",
  watch: ["src", "../../packages/core/src"]
});
