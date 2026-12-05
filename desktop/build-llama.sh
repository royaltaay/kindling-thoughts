#!/bin/bash
# Builds llama.cpp's server as one self-contained binary (Metal built in, no dylibs to ship) into
# desktop/bin/llama-server: it runs the model that gathers ideas on the Mac. Needs Xcode's command line
# tools; cmake comes from `uvx cmake` if it isn't installed. Run once before `npm run dist`.
set -euo pipefail
cd "$(dirname "$0")"
TAG="${LLAMA_TAG:-b13023}"
SRC=".cache/llama.cpp-$TAG"
CMAKE="cmake"; command -v cmake >/dev/null || CMAKE="uvx cmake"
mkdir -p .cache bin
[ -d "$SRC" ] || git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/llama.cpp "$SRC"
$CMAKE -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON -DGGML_NATIVE=OFF -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_SERVER=ON \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=13.0
$CMAKE --build "$SRC/build" --target llama-server -j 8
cp "$SRC/build/bin/llama-server" bin/llama-server
strip -x bin/llama-server
codesign -f -s - bin/llama-server
cp "$SRC/LICENSE" bin/llama.cpp-LICENSE
echo "$TAG" > bin/llama.cpp-VERSION
otool -L bin/llama-server
