import { resource } from "../game/resources.ts";

declare const textureBrand: unique symbol;
export type TextureHandle = number & { readonly [textureBrand]: true };

export type Graphics2D = {
  readonly width: number,
  readonly height: number,
  clear(rgba: number): void,
  rect(x: number, y: number, width: number, height: number, rgba: number): void,
  createTexture(width: number, height: number, rgba: Uint8Array): TextureHandle,
  destroyTexture(texture: TextureHandle): void,
  sprite(texture: TextureHandle, x: number, y: number, width: number, height: number, tint: number): void
};

export const Graphics = resource<Graphics2D>("Graphics2D");
