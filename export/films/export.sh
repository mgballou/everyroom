#!/bin/sh
# films/export.sh WORK-FOLDER   Exports Dungeon 1 with every kit that the films use, and draws the two Tiled maps.
set -e
here=$(dirname "$0") work=$1 map=$here/../test/maps/dungeon-1.json everyroom=$here/../../cli/everyroom.js
mkdir -p "$work/glb" "$work/flat"
for kit in kaykit-dungeon kenney-town kenney-nature kenney-holiday kaykit-restaurant kenney-space; do
  node "$everyroom" export --map "$map" --kit "$kit" --out "$work/glb/$kit.glb" &
done
wait
for kit in tiny-dungeon tiny-town; do
  node "$everyroom" export --map "$map" --kit "$kit" --out "$work/flat/$kit.tmj"
  node "$here/../check/draw-tiled.mjs" "$work/flat/$kit.tmj" "$work/flat/$kit-map.png" 1
done
