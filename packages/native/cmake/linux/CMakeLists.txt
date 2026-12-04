cmake_minimum_required(VERSION 3.28)
project(sdl_ts_linux_build LANGUAGES NONE)

include(ExternalProject)
include(../QuickJS.cmake)

set(quickjs_source "${CMAKE_CURRENT_BINARY_DIR}/quickjs-src")
set(quickjs_archive "${CMAKE_CURRENT_BINARY_DIR}/quickjs/libqjs.a")
set(host_build "${CMAKE_CURRENT_BINARY_DIR}/host")

ExternalProject_Add(quickjs
  ${SDLTS_QUICKJS_DOWNLOAD}
  SOURCE_DIR "${quickjs_source}"
  BINARY_DIR "${CMAKE_CURRENT_BINARY_DIR}/quickjs"
  CMAKE_ARGS
    -DCMAKE_C_COMPILER=gcc
    "-DCMAKE_BUILD_TYPE=${CMAKE_BUILD_TYPE}"
    -DBUILD_SHARED_LIBS=OFF
    -DQJS_BUILD_EXAMPLES=OFF
  BUILD_COMMAND "${CMAKE_COMMAND}" --build <BINARY_DIR> --target libqjs.a --parallel 1
  BUILD_BYPRODUCTS "${quickjs_archive}"
  STEP_TARGETS download
  BUILD_ALWAYS ON
  INSTALL_COMMAND ""
)

ExternalProject_Add(sdl
  SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../.."
  BINARY_DIR "${host_build}"
  DOWNLOAD_COMMAND ""
  CMAKE_ARGS
    -DCMAKE_C_COMPILER=clang
    "-DCMAKE_BUILD_TYPE=${CMAKE_BUILD_TYPE}"
    "-DSDLTS_QUICKJS_ARCHIVE=${quickjs_archive}"
    "-DSDLTS_QUICKJS_SOURCE=${quickjs_source}"
  BUILD_COMMAND "${CMAKE_COMMAND}" --build <BINARY_DIR> --target SDL3-static --parallel "${SDLTS_SDL_JOBS}"
  BUILD_ALWAYS ON
  INSTALL_COMMAND ""
)

# The host configure step needs QuickJS headers, then SDL can build while GCC compiles QuickJS.
ExternalProject_Add_StepDependencies(sdl configure quickjs-download)
add_custom_target(native_host ALL
  COMMAND "${CMAKE_COMMAND}" --build "${host_build}" --target sdl-ts --parallel "${SDLTS_SDL_JOBS}"
  DEPENDS sdl quickjs
  VERBATIM
)
