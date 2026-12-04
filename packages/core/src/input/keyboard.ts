import type { GamePlugin } from "../game/game.ts";
import { resource } from "../game/resources.ts";
import { platformEvent } from "../platform/platform.ts";

export class Keyboard {
  #held = new Set<string>();
  #pressed = new Set<string>();
  #released = new Set<string>();

  down(key: string) {
    return this.#held.has(key);
  }

  pressed(key: string) {
    return this.#pressed.has(key);
  }

  released(key: string) {
    return this.#released.has(key);
  }

  axis(bindings: { left: string[], right: string[], up: string[], down: string[] }) {
    const x = axisValue(this.#held, bindings.right, bindings.left);
    const y = axisValue(this.#held, bindings.down, bindings.up);
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: y / length };
  }

  key(key: string, down: boolean) {
    if(down && !this.#held.has(key)) {
      this.#held.add(key);
      this.#pressed.add(key);
    } else if(!down && this.#held.delete(key)) {
      this.#released.add(key);
    }
  }

  clearEdges() {
    this.#pressed.clear();
    this.#released.clear();
  }

  reset() {
    this.#held.clear();
    this.clearEdges();
  }
}

export const Input = resource<Keyboard>("Keyboard");
export const KeyChanged = platformEvent<{ name: string, down: boolean }>("sdl.keyboard.key");
export const KeyboardReset = platformEvent<undefined>("sdl.keyboard.reset");

export const KeyboardInput: GamePlugin = {
  install(game) {
    const keyboard = new Keyboard();
    game.withResource(Input, keyboard)
      .connectPlatform(platform => {
        const unbindKey = platform.on(KeyChanged, ({ name, down }) => keyboard.key(name, down));
        const unbindReset = platform.on(KeyboardReset, () => keyboard.reset());
        return () => {
          unbindReset();
          unbindKey();
          keyboard.reset();
        };
      })
      .addSystem("afterFixedUpdate", () => keyboard.clearEdges());
  }
};

function axisValue(held: Set<string>, positive: string[], negative: string[]) {
  return Number(positive.some(key => held.has(key))) - Number(negative.some(key => held.has(key)));
}
