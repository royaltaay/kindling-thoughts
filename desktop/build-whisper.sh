#!/bin/bash
# Builds whisper.cpp's server as one self-contained binary (Metal built in, no dylibs to ship) into
# desktop/bin/whisper-server. Needs Xcode's command line tools; cmake comes from `uvx cmake` if it
# isn't installed. Run once before `npm run dist`.
set -euo pipefail
cd "$(dirname "$0")"
TAG="${WHISPER_TAG:-v1.9.6}"
SRC=".cache/whisper.cpp-$TAG"
CMAKE="cmake"; command -v cmake >/dev/null || CMAKE="uvx cmake"
mkdir -p .cache bin
[ -d "$SRC" ] || git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp "$SRC"
$CMAKE -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_SDL2=OFF -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=13.0
$CMAKE --build "$SRC/build" --target whisper-server -j 8
cp "$SRC/build/bin/whisper-server" bin/whisper-server
strip -x bin/whisper-server
cp "$SRC/LICENSE" bin/whisper.cpp-LICENSE
otool -L bin/whisper-server
