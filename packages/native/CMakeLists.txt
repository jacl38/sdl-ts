cmake_minimum_required(VERSION 3.28)
project(sdl_ts LANGUAGES C)

include(FetchContent)
option(SDLTS_USE_SYSTEM_SDL "Use a preconfigured SDL3 package instead of downloading SDL" OFF)

if(SDLTS_USE_SYSTEM_SDL)
  find_package(SDL3 3.4 CONFIG REQUIRED)
else()
  set(SDL_SHARED OFF CACHE BOOL "Build SDL as a shared library")
  set(SDL_STATIC ON CACHE BOOL "Build SDL as a static library")
  if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
    find_package(X11 QUIET)
    if(NOT X11_Xss_FOUND)
      set(SDL_X11_XSCRNSAVER OFF CACHE BOOL "Enable X11 screen saver integration")
    endif()
  endif()
  # SDL 3.4.20
  FetchContent_Declare(SDL3
    URL https://codeload.github.com/libsdl-org/SDL/tar.gz/f00dc919ca35b9756316e86c4777392de442f9b2
    URL_HASH SHA256=e6a9c4e75de8fe719f922dddc208627f77754a502909f457a1355981f20c21e0
    EXCLUDE_FROM_ALL
  )
  FetchContent_MakeAvailable(SDL3)
endif()

set(QJS_BUILD_EXAMPLES OFF CACHE BOOL "Build QuickJS examples")
# QuickJS-NG 0.15.0
FetchContent_Declare(quickjs
  URL https://codeload.github.com/quickjs-ng/quickjs/tar.gz/433941b99fb3c5e7f98b7ebd78727972bcf467ee
  URL_HASH SHA256=ecfb5211b82c1f3bf30e07f20f906f13f857e3f795cb220933009c82e5574db2
  EXCLUDE_FROM_ALL
)
FetchContent_MakeAvailable(quickjs)

add_executable(sdl-ts src/application.c src/script.c src/renderer.c)
target_compile_features(sdl-ts PRIVATE c_std_11)
target_link_libraries(sdl-ts PRIVATE SDL3::SDL3 qjs)
install(TARGETS sdl-ts RUNTIME DESTINATION .)
