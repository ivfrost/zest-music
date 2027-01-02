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
set(GIT_SUBMODULE OFF CACHE BOOL "")

# The engine would download PCRE2 without checking it, so it is built here and
# handed to the engine as a ready library. The hash is of the release tarball,
# whose signature was checked with the PCRE2 release key
# A95536204A3BB489715231282A98E77EB6F24CA8, listed in PCRE2's SECURITY.md.
# To build without a download, set FETCHCONTENT_SOURCE_DIR_PCRE2 to an unpacked
# copy of the source. CMake does not check the hash of that copy.
include(FetchContent)
FetchContent_Declare(pcre2
  URL https://github.com/PCRE2Project/pcre2/releases/download/pcre2-10.50/pcre2-10.50.tar.gz
  URL_HASH SHA256=6b82c13aec938cc8187e31d067277160ebd2262524c3ecd2dbf392511d623e4d)
set(PCRE2_SUPPORT_JIT ON CACHE BOOL "")
set(PCRE2_STATIC_PIC ON CACHE BOOL "")
set(PCRE2_BUILD_PCRE2GREP OFF CACHE BOOL "")
set(PCRE2_BUILD_TESTS OFF CACHE BOOL "")
FetchContent_MakeAvailable(pcre2)
set(SSPLIT_USE_INTERNAL_PCRE2 OFF CACHE BOOL "" FORCE)
set(PCRE2_LIBRARIES pcre2-8-static CACHE INTERNAL "")
set(PCRE2_INCLUDE_DIRS ${pcre2_BINARY_DIR}/interface CACHE INTERNAL "")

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
