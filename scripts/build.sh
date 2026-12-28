#!/bin/sh
set -eu
PATH="$HOME/.cargo/bin:$PATH:$HOME/.blood/bin"
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null && command -v rustc >/dev/null; then
    linker="$(rustc --print target-libdir)/../bin/gcc-ld/wasm-ld"
    if [ -x "$linker" ]; then
        export BLOOD_WASM_LD="$linker"
    fi
fi

mkdir -p public
blood build model --target wasm32-unknown-unknown --emit cdylib --release -o public/model.wasm
chmod 644 public/model.wasm
