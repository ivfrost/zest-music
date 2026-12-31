cmake_minimum_required(VERSION 3.22)
project(zest_translator CXX C ASM)

set(ENGINE ${CMAKE_CURRENT_SOURCE_DIR}/../../../../vendor/translations/inference)
if(NOT EXISTS ${ENGINE}/marian-fork/CMakeLists.txt)
  message(FATAL_ERROR "The translation engine is missing. Run:\n"
    "  git submodule update --init --depth 1 modules/translator/vendor/translations\n"
    "  git -C modules/translator/vendor/translations submodule update --init --recursive --depth 1 inference")
endif()

# The engine's own settings do not reach all of its files.
set(BUILD_ARCH armv8-a CACHE STRING "")
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -DARM -DFMA -DSSE -flax-vector-conversions -include fenv.h")

set(USE_MKL OFF CACHE BOOL "")
set(COMPILE_CUDA OFF CACHE BOOL "")
set(SSPLIT_USE_INTERNAL_PCRE2 ON CACHE BOOL "")
set(GIT_SUBMODULE OFF CACHE BOOL "")

# The engine finds its git history by a path that is wrong inside a submodule.
# It is only used to stamp a revision, so drop the dependency on it.
set(STAMPED ${ENGINE}/marian-fork/src/CMakeLists.txt)
file(READ ${STAMPED} stamped)
string(REPLACE "DEPENDS \${MARIAN_GIT_DIR}/logs/HEAD" "" unstamped "${stamped}")
if(NOT unstamped STREQUAL stamped)
  file(WRITE ${STAMPED} "${unstamped}")
endif()

add_subdirectory(${ENGINE} engine EXCLUDE_FROM_ALL)

add_library(zest_translator SHARED translator.cpp)
target_compile_features(zest_translator PRIVATE cxx_std_17)
target_link_libraries(zest_translator bergamot-translator-source)
target_link_options(zest_translator PRIVATE -Wl,-z,max-page-size=16384 -Wl,--exclude-libs,ALL)
