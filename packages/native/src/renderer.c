#include "renderer.h"

bool renderer_open(Renderer *renderer, int width, int height) {
  renderer->window = SDL_CreateWindow("SDL TypeScript Engine", width, height,
                                      SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
  renderer->width = width;
  renderer->height = height;
  return renderer->window != NULL;
}

bool renderer_enable(Renderer *renderer) {
  if (renderer->gpu) return true;
  renderer->gpu = SDL_CreateGPURenderer(NULL, renderer->window);
  if (!renderer->gpu) return false;

  SDL_GPUDevice *device = SDL_GetGPURendererDevice(renderer->gpu);
  SDL_Log("SDL GPU backend: %s", SDL_GetGPUDeviceDriver(device));
  if (!SDL_SetRenderVSync(renderer->gpu, 1)) {
    SDL_Log("VSync unavailable: %s", SDL_GetError());
  }
  renderer->textures = SDL_CreateProperties();
  renderer->next_texture = 1;
  if (renderer->textures &&
      SDL_SetRenderLogicalPresentation(renderer->gpu, renderer->width, renderer->height,
                                       SDL_LOGICAL_PRESENTATION_LETTERBOX) &&
      SDL_SetRenderDrawBlendMode(renderer->gpu, SDL_BLENDMODE_BLEND)) return true;

  if (renderer->textures) SDL_DestroyProperties(renderer->textures);
  SDL_DestroyRenderer(renderer->gpu);
  renderer->textures = 0;
  renderer->gpu = NULL;
  return false;
}

void renderer_close(Renderer *renderer) {
  if (renderer->textures) SDL_DestroyProperties(renderer->textures);
  if (renderer->gpu) SDL_DestroyRenderer(renderer->gpu);
  if (renderer->window) SDL_DestroyWindow(renderer->window);
}

static bool set_color(Renderer *renderer, Uint32 rgba) {
  return SDL_SetRenderDrawColor(renderer->gpu, (Uint8)(rgba >> 24), (Uint8)(rgba >> 16),
                                (Uint8)(rgba >> 8), (Uint8)rgba);
}

bool renderer_clear(Renderer *renderer, Uint32 rgba) {
  return set_color(renderer, rgba) && SDL_RenderClear(renderer->gpu);
}

bool renderer_rect(Renderer *renderer, SDL_FRect bounds, Uint32 rgba) {
  return set_color(renderer, rgba) && SDL_RenderFillRect(renderer->gpu, &bounds);
}

bool renderer_present(Renderer *renderer) {
  if (renderer->gpu) return SDL_RenderPresent(renderer->gpu);
  SDL_Delay(1);
  return true;
}

static void SDLCALL destroy_texture(void *userdata, void *texture) {
  (void)userdata;
  SDL_DestroyTexture(texture);
}

static void texture_key(char key[16], Uint32 handle) {
  SDL_snprintf(key, 16, "%u", (unsigned)handle);
}

Uint32 renderer_create_texture(Renderer *renderer, int width, int height, Uint8 *rgba) {
  if (renderer->next_texture == 0) {
    SDL_SetError("Texture handle space exhausted");
    return 0;
  }
  SDL_Surface *surface = SDL_CreateSurfaceFrom(width, height, SDL_PIXELFORMAT_RGBA32, rgba, width * 4);
  if (!surface) return 0;
  SDL_Texture *texture = SDL_CreateTextureFromSurface(renderer->gpu, surface);
  SDL_DestroySurface(surface);
  if (!texture) return 0;

  Uint32 handle = renderer->next_texture++;
  char key[16];
  texture_key(key, handle);
  if (!SDL_SetTextureScaleMode(texture, SDL_SCALEMODE_NEAREST) ||
      !SDL_SetTextureBlendMode(texture, SDL_BLENDMODE_BLEND)) {
    SDL_DestroyTexture(texture);
    return 0;
  }
  if (!SDL_SetPointerPropertyWithCleanup(renderer->textures, key, texture, destroy_texture, NULL)) return 0;
  return handle;
}

bool renderer_destroy_texture(Renderer *renderer, Uint32 handle) {
  char key[16];
  texture_key(key, handle);
  return SDL_ClearProperty(renderer->textures, key);
}

bool renderer_sprite(Renderer *renderer, Uint32 handle, SDL_FRect bounds, Uint32 tint) {
  char key[16];
  texture_key(key, handle);
  SDL_Texture *texture = SDL_GetPointerProperty(renderer->textures, key, NULL);
  if (!texture) return SDL_SetError("Unknown texture handle %u", (unsigned)handle);
  return SDL_SetTextureColorMod(texture, (Uint8)(tint >> 24), (Uint8)(tint >> 16), (Uint8)(tint >> 8)) &&
         SDL_SetTextureAlphaMod(texture, (Uint8)tint) &&
         SDL_RenderTexture(renderer->gpu, texture, NULL, &bounds);
}
