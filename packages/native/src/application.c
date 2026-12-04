#define SDL_MAIN_USE_CALLBACKS 1
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>

#include "script.h"

enum { WIDTH = 800, HEIGHT = 480 };

typedef struct {
  Renderer renderer;
  Script script;
  Uint64 previous_ns;
  Uint64 frames_remaining;
} Application;

static bool read_arguments(int argc, char **argv, const char **bundle, Uint64 *frames) {
  for (int i = 1; i < argc; i++) {
    if (SDL_strcmp(argv[i], "--bundle") == 0 && i + 1 < argc) {
      *bundle = argv[++i];
    } else if (SDL_strcmp(argv[i], "--frames") == 0 && i + 1 < argc) {
      const char *value = argv[++i];
      char *end;
      *frames = SDL_strtoull(value, &end, 10);
      if (!SDL_isdigit(*value) || *end || !*frames) return SDL_SetError("Expected a positive frame count");
    } else {
      return SDL_SetError("Usage: sdl-ts [--bundle path/to/game.js] [--frames count]");
    }
  }
  return true;
}

SDL_AppResult SDL_AppInit(void **state, int argc, char **argv) {
  Application *app = SDL_calloc(1, sizeof(*app));
  if (!app) return SDL_APP_FAILURE;
  *state = app;

  const char *bundle = NULL;
  if (!read_arguments(argc, argv, &bundle, &app->frames_remaining) ||
      !SDL_Init(SDL_INIT_VIDEO) || !renderer_open(&app->renderer, WIDTH, HEIGHT)) {
    SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s", SDL_GetError());
    return SDL_APP_FAILURE;
  }

  char *adjacent = NULL;
  if (!bundle) {
    const char *base = SDL_GetBasePath();
    if (base && SDL_asprintf(&adjacent, "%sgame.js", base) >= 0) bundle = adjacent;
  }
  bool opened = bundle && script_open(&app->script, &app->renderer, bundle);
  SDL_free(adjacent);
  if (!opened) {
    SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s", SDL_GetError());
    return SDL_APP_FAILURE;
  }
  app->previous_ns = SDL_GetTicksNS();
  return SDL_APP_CONTINUE;
}

SDL_AppResult SDL_AppEvent(void *state, SDL_Event *event) {
  if (event->type == SDL_EVENT_QUIT) return SDL_APP_SUCCESS;
  // The QuickJS context and window belong to the SDL main thread.
  if (!SDL_IsMainThread()) return SDL_APP_CONTINUE;
  Application *app = state;
  switch (event->type) {
    case SDL_EVENT_WINDOW_CLOSE_REQUESTED:
      return SDL_APP_SUCCESS;
    case SDL_EVENT_KEY_DOWN:
    case SDL_EVENT_KEY_UP: {
      if (event->key.scancode == SDL_SCANCODE_ESCAPE) return SDL_APP_SUCCESS;
      const char *name = SDL_GetScancodeName(event->key.scancode);
      if (*name && !event->key.repeat &&
          !script_key(&app->script, name, event->type == SDL_EVENT_KEY_DOWN)) return SDL_APP_FAILURE;
      break;
    }
    case SDL_EVENT_WINDOW_FOCUS_LOST:
      if (!script_reset_input(&app->script)) return SDL_APP_FAILURE;
      break;
  }
  return SDL_APP_CONTINUE;
}

SDL_AppResult SDL_AppIterate(void *state) {
  Application *app = state;
  Uint64 now = SDL_GetTicksNS();
  double dt = (double)(now - app->previous_ns) / (double)SDL_NS_PER_SECOND;
  app->previous_ns = now;

  if (!script_frame(&app->script, dt)) return SDL_APP_FAILURE;
  if (!renderer_present(&app->renderer)) {
    SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Presenting frame: %s", SDL_GetError());
    return SDL_APP_FAILURE;
  }
  if (app->frames_remaining && --app->frames_remaining == 0) return SDL_APP_SUCCESS;
  return SDL_APP_CONTINUE;
}

void SDL_AppQuit(void *state, SDL_AppResult result) {
  (void)result;
  Application *app = state;
  if (!app) return;
  script_close(&app->script);
  renderer_close(&app->renderer);
  SDL_free(app);
}
