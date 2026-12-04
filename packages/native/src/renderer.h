#ifndef SDLTS_RENDERER_H
#define SDLTS_RENDERER_H

#include <SDL3/SDL.h>

typedef struct {
  SDL_Window *window;
  int width, height;
  SDL_Renderer *gpu;
  SDL_PropertiesID textures;
  Uint32 next_texture;
} Renderer;

bool renderer_open(Renderer *renderer, int width, int height);
bool renderer_enable(Renderer *renderer);
void renderer_close(Renderer *renderer);
bool renderer_clear(Renderer *renderer, Uint32 rgba);
bool renderer_rect(Renderer *renderer, SDL_FRect bounds, Uint32 rgba);
Uint32 renderer_create_texture(Renderer *renderer, int width, int height, Uint8 *rgba);
bool renderer_destroy_texture(Renderer *renderer, Uint32 handle);
bool renderer_sprite(Renderer *renderer, Uint32 handle, SDL_FRect bounds, Uint32 tint);
bool renderer_present(Renderer *renderer);

#endif
