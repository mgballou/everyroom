#!/usr/bin/env bash
# Sets up a Linux machine to build this folder with Rattle's official compiler: the one that Rattle's own
# bootstrap.sh built from Anthropic's source, and that we kept. Give it the folder that holds the kept files:
#
#   tools/setup_official.sh /content/kept
#
# It checks each file against the SHA-256 below, gets Bazel, and puts Rattle's source beside this folder,
# with the compiler and the recorded proofs of Rattle's own library where Rattle's Bazel rules look for them.
set -euo pipefail
kept=$(cd "${1:?give the folder that holds rattle, checked.tar.gz and notices.tar.gz}" && pwd)
here=$(cd "$(dirname "$0")/.." && pwd)
beside=$(dirname "$here")
commit=3237c1496bb7566637d2bacf51c67d8c984d4e56
bin=${BIN:-/usr/local/bin}  # where Bazel goes; writing to /usr/local/bin needs root
bazelisk=37c6c243a5a0d2cb6a16a74012c108c47ae9eb5c0455251881e66e7f393a4ce1

# The files of the release compiler-3237c149.
(cd "$kept" && sha256sum -c) <<'SUMS'
f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0  rattle
5e7eba556b6e8ea40790132df99c77328b25a58ea0beb02f2bbf1f9613d0f785  checked.tar.gz
e09fe3d7d359b9ba89a4c1a4dcf183e261f7fd900dd50fafb5acf6f0554b1261  notices.tar.gz
SUMS

curl -fsSL -o "$bin/bazel" https://github.com/bazelbuild/bazelisk/releases/download/v1.31.0/bazelisk-linux-amd64
echo "$bazelisk  $bin/bazel" | sha256sum -c
chmod +x "$bin/bazel"

# MODULE.bazel looks for Rattle's source here.
git clone -q https://github.com/anthropics/rattle.git "$beside/rattle-src"
git -C "$beside/rattle-src" checkout -q "$commit"

# Rattle's rules run build/rattle, and with `--define checked=take` copy proof results from build/checked.
build="$beside/rattle-src/rattle/build"
install -D -m 755 "$kept/rattle" "$build/rattle"
tar -xzf "$kept/checked.tar.gz" -C "$build"
tar -xzf "$kept/notices.tar.gz" -C "$build"
echo "The official compiler is in place: $build/rattle"
