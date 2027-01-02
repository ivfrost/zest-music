#!/usr/bin/env bash
# Builds the codec static libs that react-native-audio-api 1.0.0 links on Android
# (rn-audio-libs v4.0.0: ogg 1.3.5, opus 1.6.1, opusfile 0.12, vorbis 1.3.7) from source.
#
#   ANDROID_NDK=/path/to/ndk [CMAKE=...] [ABIS="arm64-v8a ..."] [SRC=/dir/with/sources] \
#     build-codecs.sh OUT_DIR [MODULE_DIR]
#
# SRC      directory holding ogg/ opus/ opusfile/ vorbis/ git checkouts (F-Droid srclibs).
#          Without it the pinned commits are fetched into a fresh temporary directory.
# OUT_DIR  receives android/<abi>/lib*.a and include/.
# MODULE_DIR  node_modules/react-native-audio-api; if given, the libs are copied into it.
set -euo pipefail

OUT=${1:?usage: build-codecs.sh OUT_DIR [MODULE_DIR]}
MODULE=${2:-}
NDK=${ANDROID_NDK:-${ANDROID_NDK_ROOT:?set ANDROID_NDK}}
CMAKE=${CMAKE:-cmake}
API=${ANDROID_API:-24}
# The download script skips fetching only when all four are present.
ABIS=${ABIS:-arm64-v8a armeabi-v7a x86 x86_64}
JOBS=${JOBS:-$(nproc)}

declare -A COMMIT=(
  [ogg]=e1774cd77f471443541596e09078e78fdc342e4f      # v1.3.5
  [opus]=22244de5a79bd1d6d623c32e72bf1954b56235be     # v1.6.1
  [opusfile]=a55c164e9891a9326188b7d4d216ec9a88373739 # v0.12
  [vorbis]=0657aee69dec8508a0011f47f3b69d7538e9d262   # v1.3.7
)

mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
WORK=$(mktemp -d)
echo "work dir: $WORK"

if [ -z "${SRC:-}" ]; then
  SRC=$WORK/src
  for n in "${!COMMIT[@]}"; do
    mkdir -p "$SRC/$n"
    git -C "$SRC/$n" init -q
    git -C "$SRC/$n" fetch -q --depth 1 "https://github.com/xiph/$n.git" "${COMMIT[$n]}"
    git -C "$SRC/$n" checkout -q FETCH_HEAD
    # opus reads its version from "git describe", which needs the tag.
    [ "$n" != opus ] || git -C "$SRC/$n" tag v1.6.1
  done
fi
SRC=$(cd "$SRC" && pwd)

for n in "${!COMMIT[@]}"; do
  head=$(git -C "$SRC/$n" rev-parse HEAD)
  [ "$head" = "${COMMIT[$n]}" ] || { echo "$n: expected ${COMMIT[$n]}, got $head" >&2; exit 1; }
done

TC=$(echo "$NDK"/toolchains/llvm/prebuilt/*)
STRIP=$TC/bin/llvm-strip
AR=$TC/bin/llvm-ar

for abi in $ABIS; do
  case $abi in
    arm64-v8a)   triple=aarch64-linux-android ;;
    armeabi-v7a) triple=armv7a-linux-androideabi ;;
    x86_64)      triple=x86_64-linux-android ;;
    x86)         triple=i686-linux-android ;;
    *) echo "unknown ABI $abi" >&2; exit 1 ;;
  esac
  B=$WORK/$abi
  P=$B/prefix
  maps="-ffile-prefix-map=$SRC=. -ffile-prefix-map=$B=."

  build() { # name, extra cmake args...
    local n=$1; shift
    # CFLAGS (not -DCMAKE_C_FLAGS) so the NDK toolchain's default flags are kept.
    CFLAGS="$maps" PKG_CONFIG_LIBDIR="$P/lib/pkgconfig" "$CMAKE" -S "$SRC/$n" -B "$B/$n" \
      ${NINJA:+-G Ninja -DCMAKE_MAKE_PROGRAM="$NINJA"} \
      -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
      -DANDROID_ABI="$abi" -DANDROID_PLATFORM="android-$API" \
      -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF \
      -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
      -DCMAKE_INSTALL_PREFIX="$P" -DCMAKE_INSTALL_LIBDIR=lib "$@"
    "$CMAKE" --build "$B/$n" -j "$JOBS"
    "$CMAKE" --install "$B/$n"
  }

  build ogg -DINSTALL_DOCS=OFF
  build opus
  build vorbis \
    -DCMAKE_FIND_ROOT_PATH="$P" \
    -DOGG_INCLUDE_DIR="$P/include" -DOGG_LIBRARY="$P/lib/libogg.a"

  # opusfile 0.12 has no CMake build: four files, HTTP support left out (as upstream).
  mkdir -p "$B/opusfile"
  objs=()
  for f in info internal opusfile stream; do
    "$TC/bin/clang" --target="$triple$API" -O3 -DNDEBUG -fPIC $maps \
      -ffile-prefix-map="$SRC/opusfile"=. \
      -DOP_HAVE_LRINTF -D_FILE_OFFSET_BITS=64 \
      -I"$SRC/opusfile/include" -I"$P/include" -I"$P/include/opus" \
      -c "$SRC/opusfile/src/$f.c" -o "$B/opusfile/$f.o"
    objs+=("$B/opusfile/$f.o")
  done
  "$AR" rcsD "$B/opusfile/libopusfile.a" "${objs[@]}"
  cp "$B/opusfile/libopusfile.a" "$P/lib/"
  cp "$SRC/opusfile/include/opusfile.h" "$P/include/opus/"

  mkdir -p "$OUT/android/$abi"
  for l in ogg opus opusfile vorbis vorbisenc vorbisfile; do
    cp "$P/lib/lib$l.a" "$OUT/android/$abi/"
    "$STRIP" --strip-debug "$OUT/android/$abi/lib$l.a"
  done
done

mkdir -p "$OUT/include/opusfile"
cp -R "$P/include/ogg" "$P/include/opus" "$P/include/vorbis" "$OUT/include/"
mv "$OUT/include/opus/opusfile.h" "$OUT/include/opusfile/"

if [ -n "$MODULE" ]; then
  mkdir -p "$MODULE/common/cpp/audioapi/external/include"
  for abi in $ABIS; do
    dest=$MODULE/common/cpp/audioapi/external/android/$abi
    mkdir -p "$dest"
    cp "$OUT/android/$abi"/lib*.a "$dest/"
  done
  cp -R "$OUT/include/." "$MODULE/common/cpp/audioapi/external/include/"
fi
echo "done: $OUT"
