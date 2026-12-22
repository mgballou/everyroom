#!/bin/sh
# films/build.sh WORK-FOLDER [export] [wide] [tall] [pair] [stills] [times]   Makes the website's films and stills in WORK-FOLDER/web.
# With no part named it makes them all, one after the other, in about fifteen minutes.
set -e
here=$(dirname "$0") work=$(realpath -m "$1"); shift
[ $# -gt 0 ] || set -- export wide tall pair stills times
kits=kaykit-dungeon,kenney-town,kenney-nature,kenney-holiday,kaykit-restaurant,kenney-space
mkdir -p "$work/web"
for part; do case $part in
  export) "$here/export.sh" "$work" ;;
  wide|tall)
    mkdir -p "$work/walks"
    for kit in $(echo $kits | tr , " "); do nice -n 10 node "$here/walk.mjs" "$work/glb" $kit "$work/walks/$kit-$part.mp4" $part; done
    node "$here/cut-walk.mjs" "$work/walks" $kits "$work/web/one-walk-$part.mp4" "$work/web/one-walk-$part.jpg" $part ;;
  pair) for cut in wide tall; do nice -n 10 node "$here/pair.mjs" "$work" "$work/web/2d-and-3d-$cut.mp4" "$work/web/2d-and-3d-$cut" $cut; done ;;
  stills) nice -n 10 node "$here/stills.mjs" "$work/glb" $kits "$work/web" 268 ;;
  times) node "$here/kits.mjs" "$work/web/kits.json" $kits ;;
  *) echo "no part is called $part" >&2; exit 1 ;;
esac; done
