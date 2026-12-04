import game from "sdl-ts:game";
import { Platform } from "../src/index.ts";

let platform: Platform;

Object.assign(globalThis, {
  SdlGame: {
    start(capabilities: Readonly<Record<string, unknown>>) {
      platform = new Platform(capabilities);
      game.start(platform);
    },
    stop: game.stop.bind(game),
    frame: game.frame.bind(game),
    event(id: string, payload: unknown) {
      platform.dispatch(id, payload);
    }
  }
});
