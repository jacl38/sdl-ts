# QuickJS-NG 0.15.0
set(SDLTS_QUICKJS_DOWNLOAD
  URL https://codeload.github.com/quickjs-ng/quickjs/tar.gz/433941b99fb3c5e7f98b7ebd78727972bcf467ee
  URL_HASH SHA256=ecfb5211b82c1f3bf30e07f20f906f13f857e3f795cb220933009c82e5574db2
)

function(sdlts_import_quickjs archive source)
  find_package(Threads REQUIRED)
  add_library(qjs STATIC IMPORTED)
  set_target_properties(qjs PROPERTIES
    IMPORTED_LOCATION "${archive}"
    INTERFACE_INCLUDE_DIRECTORIES "${source}"
    INTERFACE_LINK_LIBRARIES "${CMAKE_DL_LIBS};m;Threads::Threads"
  )
endfunction()
