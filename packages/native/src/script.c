#include "script.h"

#include <math.h>
#include <float.h>

static void log_exception(JSContext *context, const char *operation) {
  JSValue error = JS_GetException(context);
  const char *message = JS_ToCString(context, error);
  SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s: %s", operation, message ? message : "JavaScript exception");
  if (message) JS_FreeCString(context, message);

  if (JS_IsObject(error)) {
    JSValue stack = JS_GetPropertyStr(context, error, "stack");
    if (JS_IsString(stack)) {
      const char *trace = JS_ToCString(context, stack);
      if (trace) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s", trace);
        JS_FreeCString(context, trace);
      }
    }
    JS_FreeValue(context, stack);
  }
  JS_FreeValue(context, error);
}

static int interrupt_script(JSRuntime *runtime, void *opaque) {
  (void)runtime;
  Script *script = opaque;
  return SDL_GetTicks() >= script->deadline;
}

static JSValue clear(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  Script *script = JS_GetContextOpaque(context);
  if (!script->drawing) return JS_ThrowTypeError(context, "clear is only available during a frame");

  Uint32 rgba;
  if (argc != 1) return JS_ThrowTypeError(context, "clear requires an RGBA color");
  if (JS_ToUint32(context, &rgba, argv[0]) < 0) return JS_EXCEPTION;
  if (!renderer_clear(script->renderer, rgba)) return JS_ThrowInternalError(context, "%s", SDL_GetError());
  return JS_UNDEFINED;
}

static bool read_bounds(JSContext *context, JSValueConst *argv, SDL_FRect *bounds) {
  float values[4];
  for (int i = 0; i < 4; i++) {
    double value;
    if (JS_ToFloat64(context, &value, argv[i]) < 0) return false;
    if (!isfinite(value) || fabs(value) > FLT_MAX || (i >= 2 && value < 0)) {
      JS_ThrowRangeError(context, "Invalid rectangle bounds");
      return false;
    }
    values[i] = (float)value;
  }
  *bounds = (SDL_FRect){ values[0], values[1], values[2], values[3] };
  return true;
}

static JSValue rect(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  Script *script = JS_GetContextOpaque(context);
  if (!script->drawing) return JS_ThrowTypeError(context, "rect is only available during a frame");
  if (argc != 5) return JS_ThrowTypeError(context, "rect requires x, y, width, height and RGBA");

  SDL_FRect bounds;
  Uint32 rgba;
  if (!read_bounds(context, argv, &bounds) || JS_ToUint32(context, &rgba, argv[4]) < 0) return JS_EXCEPTION;
  if (!renderer_rect(script->renderer, bounds, rgba)) return JS_ThrowInternalError(context, "%s", SDL_GetError());
  return JS_UNDEFINED;
}

static JSValue create_texture(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  Script *script = JS_GetContextOpaque(context);
  if (argc != 3) return JS_ThrowTypeError(context, "createTexture requires a width, height and Uint8Array");

  double width, height;
  if (JS_ToFloat64(context, &width, argv[0]) < 0 || JS_ToFloat64(context, &height, argv[1]) < 0) return JS_EXCEPTION;
  int limit = (int)SDL_GetNumberProperty(SDL_GetRendererProperties(script->renderer->gpu),
                                        SDL_PROP_RENDERER_MAX_TEXTURE_SIZE_NUMBER, 4096);
  if (!isfinite(width) || !isfinite(height) || width < 1 || height < 1 ||
      width > limit || height > limit || width != floor(width) || height != floor(height)) {
    return JS_ThrowRangeError(context, "Invalid texture dimensions");
  }

  size_t size;
  Uint8 *data = JS_GetUint8Array(context, &size, argv[2]);
  if (!data && JS_HasException(context)) return JS_EXCEPTION;
  if (!data || size != (size_t)width * (size_t)height * 4) {
    return JS_ThrowRangeError(context, "A texture needs exactly four bytes per pixel");
  }
  Uint32 handle = renderer_create_texture(script->renderer, (int)width, (int)height, data);
  if (!handle) return JS_ThrowInternalError(context, "%s", SDL_GetError());
  return JS_NewUint32(context, handle);
}

static JSValue destroy_texture(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  Script *script = JS_GetContextOpaque(context);
  Uint32 handle;
  if (argc != 1) return JS_ThrowTypeError(context, "destroyTexture requires a texture handle");
  if (JS_ToUint32(context, &handle, argv[0]) < 0) return JS_EXCEPTION;
  if (!renderer_destroy_texture(script->renderer, handle)) return JS_ThrowInternalError(context, "%s", SDL_GetError());
  return JS_UNDEFINED;
}

static JSValue sprite(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  Script *script = JS_GetContextOpaque(context);
  if (!script->drawing) return JS_ThrowTypeError(context, "sprite is only available during a frame");
  if (argc != 6) return JS_ThrowTypeError(context, "sprite requires a texture handle, bounds and tint");
  SDL_FRect bounds;
  Uint32 handle, tint;
  if (JS_ToUint32(context, &handle, argv[0]) < 0 || !read_bounds(context, argv + 1, &bounds) ||
      JS_ToUint32(context, &tint, argv[5]) < 0) return JS_EXCEPTION;
  if (!renderer_sprite(script->renderer, handle, bounds, tint)) return JS_ThrowInternalError(context, "%s", SDL_GetError());
  return JS_UNDEFINED;
}

static JSValue get_graphics(JSContext *context, JSValueConst receiver, int argc, JSValueConst *argv) {
  (void)receiver;
  (void)argc;
  (void)argv;
  Script *script = JS_GetContextOpaque(context);
  Renderer *renderer = script->renderer;
  if (!renderer_enable(renderer)) return JS_ThrowInternalError(context, "%s", SDL_GetError());

  static const JSCFunctionListEntry functions[] = {
    JS_CFUNC_DEF("clear", 1, clear),
    JS_CFUNC_DEF("rect", 5, rect),
    JS_CFUNC_DEF("createTexture", 3, create_texture),
    JS_CFUNC_DEF("destroyTexture", 1, destroy_texture),
    JS_CFUNC_DEF("sprite", 6, sprite)
  };
  JSValue graphics = JS_NewObject(context);
  if (JS_IsException(graphics)) return JS_EXCEPTION;
  if (JS_SetPropertyFunctionList(context, graphics, functions, SDL_arraysize(functions)) < 0 ||
      JS_SetPropertyStr(context, graphics, "width", JS_NewInt32(context, renderer->width)) < 0 ||
      JS_SetPropertyStr(context, graphics, "height", JS_NewInt32(context, renderer->height)) < 0) {
    JS_FreeValue(context, graphics);
    return JS_EXCEPTION;
  }

  return graphics;
}

static JSValue create_host(JSContext *context) {
  JSValue host = JS_NewObject(context);
  if (JS_IsException(host)) return JS_EXCEPTION;
  if (JS_SetPropertyStr(context, host, "sdl.graphics2d", JS_NewCFunction(context, get_graphics, "graphics2D", 0)) < 0) {
    JS_FreeValue(context, host);
    return JS_EXCEPTION;
  }
  return host;
}

static bool call(Script *script, JSValueConst function, const char *name, int argc, JSValueConst *argv) {
  script->deadline = SDL_GetTicks() + 1000;
  JSValue result = JS_Call(script->context, function, JS_UNDEFINED, argc, argv);
  if (JS_IsException(result)) {
    log_exception(script->context, name);
    return false;
  }
  JS_FreeValue(script->context, result);

  JSContext *job_context;
  while (JS_IsJobPending(script->runtime)) {
    if (SDL_GetTicks() >= script->deadline) {
      SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s: JavaScript job deadline exceeded", name);
      return false;
    }
    if (JS_ExecutePendingJob(script->runtime, &job_context) < 0) {
      log_exception(job_context, name);
      return false;
    }
  }
  return true;
}

bool script_open(Script *script, Renderer *renderer, const char *path) {
  script->frame = JS_UNDEFINED;
  script->stop = JS_UNDEFINED;
  script->event = JS_UNDEFINED;
  script->renderer = renderer;
  script->runtime = JS_NewRuntime();
  if (!script->runtime) return SDL_SetError("Could not allocate the QuickJS runtime");
  JS_SetMemoryLimit(script->runtime, 64 * 1024 * 1024);
  JS_SetInterruptHandler(script->runtime, interrupt_script, script);
  script->context = JS_NewContext(script->runtime);
  if (!script->context) return SDL_SetError("Could not allocate the QuickJS context");

  JSContext *context = script->context;
  JS_SetContextOpaque(context, script);
  size_t size;
  char *source = SDL_LoadFile(path, &size);
  if (!source) return false;

  script->deadline = SDL_GetTicks() + 1000;
  JSValue result = JS_Eval(context, source, size, path, JS_EVAL_TYPE_GLOBAL);
  SDL_free(source);
  if (JS_IsException(result)) {
    log_exception(context, "Evaluating script bundle");
    return SDL_SetError("Could not evaluate '%s'", path);
  }
  JS_FreeValue(context, result);

  JSValue global = JS_GetGlobalObject(context);
  JSValue game = JS_GetPropertyStr(context, global, "SdlGame");
  JS_FreeValue(context, global);
  if (!JS_IsObject(game)) {
    JS_FreeValue(context, game);
    return SDL_SetError("Script bundle must expose SdlGame. Build it with the SDL TypeScript CLI first");
  }
  JSValue start = JS_GetPropertyStr(context, game, "start");
  script->stop = JS_GetPropertyStr(context, game, "stop");
  script->frame = JS_GetPropertyStr(context, game, "frame");
  script->event = JS_GetPropertyStr(context, game, "event");
  JS_FreeValue(context, game);
  bool valid = JS_IsFunction(context, start) && JS_IsFunction(context, script->stop) &&
               JS_IsFunction(context, script->frame) &&
               JS_IsFunction(context, script->event);
  if (!valid) {
    JS_FreeValue(context, start);
    return SDL_SetError("SdlGame must export start, stop, frame and event");
  }

  JSValue host = create_host(context);
  if (JS_IsException(host)) log_exception(context, "Creating script host");
  else script->started = call(script, start, "Starting game", 1, &host);
  JS_FreeValue(context, host);
  JS_FreeValue(context, start);
  return script->started || SDL_SetError("Could not start '%s'", path);
}

void script_close(Script *script) {
  if (script->context) {
    if (script->started) call(script, script->stop, "Stopping game", 0, NULL);
    JS_FreeValue(script->context, script->stop);
    JS_FreeValue(script->context, script->frame);
    JS_FreeValue(script->context, script->event);
    JS_FreeContext(script->context);
  }
  if (script->runtime) JS_FreeRuntime(script->runtime);
}

bool script_frame(Script *script, double elapsed) {
  JSValue dt = JS_NewFloat64(script->context, elapsed);
  script->drawing = true;
  bool ok = call(script, script->frame, "Game frame", 1, &dt);
  script->drawing = false;
  JS_FreeValue(script->context, dt);
  return ok;
}

static bool dispatch_event(Script *script, const char *id, JSValueConst payload) {
  JSValue args[] = { JS_NewString(script->context, id), payload };
  if (JS_IsException(args[0])) {
    log_exception(script->context, "Creating platform event");
    return false;
  }
  bool ok = call(script, script->event, id, 2, args);
  JS_FreeValue(script->context, args[0]);
  return ok;
}

bool script_key(Script *script, const char *key, bool down) {
  JSContext *context = script->context;
  JSValue payload = JS_NewObject(context);
  if (JS_IsException(payload) ||
      JS_SetPropertyStr(context, payload, "name", JS_NewString(context, key)) < 0 ||
      JS_SetPropertyStr(context, payload, "down", JS_NewBool(context, down)) < 0) {
    log_exception(context, "Creating key event");
    JS_FreeValue(context, payload);
    return false;
  }
  bool ok = dispatch_event(script, "sdl.keyboard.key", payload);
  JS_FreeValue(context, payload);
  return ok;
}

bool script_reset_input(Script *script) {
  return dispatch_event(script, "sdl.keyboard.reset", JS_UNDEFINED);
}
