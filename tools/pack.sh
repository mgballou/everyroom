#!/usr/bin/env bash
# Packs the download: the everyroom command, the five programs, the exporter, the kits and the example orders.
#
#   tools/pack.sh PROGRAMS NOTICES COMPILER OUT
#
# PROGRAMS holds the five built programs, NOTICES is Rattle's notices.tar.gz, and COMPILER is a text file that says
# which compiler built them. OUT gets everyroom-linux-x86_64.tar.gz.
set -euo pipefail
programs=${1:?} notices=${2:?} compiler=${3:?} out=${4:?}
here=$(cd "$(dirname "$0")/.." && pwd)
name=everyroom-linux-x86_64
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stage=$work/$name

mkdir -p "$stage/cli" "$stage/export" "$stage/examples/layouts" "$stage/examples/tiles" "$out"
for bin in check_room list_floor build_room build_layout build_tiled; do
  install -m 755 "$programs/$bin" "$stage/$bin"
done
install -m 755 "$here/cli/everyroom.js" "$stage/cli/everyroom.js"
install -m 644 "$here/cli/package.json" "$stage/cli/package.json"
ln -s cli/everyroom.js "$stage/everyroom"
cp -r "$here/export/src" "$here/export/kits" "$stage/export/"
install -m 644 "$here/export/package.json" "$stage/export/package.json"
install -m 644 "$here"/examples/*.order "$here"/examples/*.room "$stage/examples/"
install -m 644 "$here"/examples/layouts/*.order "$stage/examples/layouts/"
install -m 644 "$here"/examples/tiles/*.tiles "$stage/examples/tiles/"
install -m 644 "$here/LICENSE" "$stage/LICENSE"
install -m 644 "$notices" "$stage/notices.tar.gz"
install -m 644 "$compiler" "$stage/COMPILER.txt"
chmod -R u=rwX,go=rX "$stage"

tar -czf "$out/$name.tar.gz" --owner=0 --group=0 -C "$work" "$name"
