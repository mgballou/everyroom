#!/bin/sh
# films/strips.sh FILM.mp4 OUT.jpg COLUMNS WIDTH FRAME...   Lays the named frames of a film out as one sheet, to look at.
film=$1 out=$2 cols=$3 width=$4; shift 4
pick=$(for f in "$@"; do printf 'eq(n,%s)+' "$f"; done)
rows=$(( ($# + cols - 1) / cols ))
ffmpeg -hide_banner -loglevel error -y -i "$film" -vf "select='${pick%+}',scale=$width:-2,tile=${cols}x${rows}:padding=4" -fps_mode vfr -frames:v 1 -q:v 3 "$out"
