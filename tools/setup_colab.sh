#!/usr/bin/env bash
# Sets up a throwaway Linux machine to build this folder. Run it there, and never on your own computer:
# it installs a compiler that another developer built.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
beside=$(dirname "$here")
commit=3237c1496bb7566637d2bacf51c67d8c984d4e56
bin=${BIN:-/usr/local/bin}  # where Bazel goes; writing to /usr/local/bin needs root
bazelisk=37c6c243a5a0d2cb6a16a74012c108c47ae9eb5c0455251881e66e7f393a4ce1
toolchain=fd8940895869c128ae6f43b01366ef292168f139a247633582601b729179fcca

curl -fsSL -o "$bin/bazel" https://github.com/bazelbuild/bazelisk/releases/download/v1.31.0/bazelisk-linux-amd64
echo "$bazelisk  $bin/bazel" | sha256sum -c
chmod +x "$bin/bazel"

mkdir -p "$beside/toolchain"
cd "$beside/toolchain"
curl -fsSLO https://github.com/mikamika06/rattleup/releases/download/rattle-3237c1496/rattle-x86_64-linux.tar.gz
echo "$toolchain  rattle-x86_64-linux.tar.gz" | sha256sum -c
tar -xzf rattle-x86_64-linux.tar.gz

# MODULE.bazel looks for Rattle's source here.
git clone -q https://github.com/anthropics/rattle.git "$beside/rattle-src"
git -C "$beside/rattle-src" checkout -q "$commit"
rattle-x86_64-linux/bin/rattle-bazel-setup "$beside/rattle-src/rattle"
