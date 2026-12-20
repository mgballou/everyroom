#!/bin/sh
# check/godot.sh PROJECT : imports the maps of a test project, and reads them back. GODOT names the program.
set -eu
here=$(dirname "$0"); project=$1; godot=${GODOT:-godot}
cp "$here"/godot/* "$project"/
"$godot" --headless --path "$project" --import > "$project/import.log" 2>&1
# Godot can't draw without a screen. On WSL, DISPLAY=:0 is one.
"$godot" --path "$project" --rendering-driver opengl3 --script res://check.gd 2>&1 | grep -vE 'V-Sync|set_use_vsync|^$'
for json in "$project"/maps/*.json; do
  name=$(basename "$json" .json)
  for found in "$project/out/$name"-*.json; do node "$here/compare.mjs" "$json" "$found" || failed=1; done
done
exit ${failed:-0}
