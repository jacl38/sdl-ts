#ifndef SDLTS_SCRIPT_H
#define SDLTS_SCRIPT_H

#include "renderer.h"
#include <quickjs.h>

typedef struct {
  JSRuntime *runtime;
  JSContext *context;
  JSValue frame;
  JSValue stop;
  bool started;
  JSValue event;
  Renderer *renderer;
  Uint64 deadline;
  bool drawing;
} Script;

bool script_open(Script *script, Renderer *renderer, const char *path);
void script_close(Script *script);
bool script_frame(Script *script, double elapsed);
bool script_key(Script *script, const char *key, bool down);
bool script_reset_input(Script *script);

#endif
