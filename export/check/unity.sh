#!/bin/sh
# check/unity.sh PROJECT : imports the maps of a test project with Unity 6000.3.26f1, and reads them back.
set -eu
here=$(dirname "$0"); project=$1
mkdir -p "$project/Assets/Editor"; cp "$here/unity/Check.cs" "$project/Assets/Editor/"
rm -rf "$project/Out"
: > "$project/check.log"  # on WSL, only a file that exists gets a Windows path
unity run "$project" --editor-version 6000.3.26f1 --timeout 570 --no-tail --log-file "$project/check.log" -- -executeMethod Check.Run > /dev/null 2>&1 || echo "Unity failed; see $project/check.log"
grep -E "^CHECK|error CS" "$project/check.log" || true
for json in "$project"/Assets/Maps/*.json; do
  name=$(basename "$json" .json)
  for found in "$project/Out/$name"-*.json; do node "$here/compare.mjs" "$json" "$found" || failed=1; done
done
exit ${failed:-0}
