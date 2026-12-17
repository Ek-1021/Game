#!/bin/bash
# Lab animation strip: the same camera angle at several animation times, side by side.
# Usage: tsheet.sh <model> <anim> <angle> <out.png> "<extra query>" <times...>
# Needs: dev server on :5173 (npm run dev), Playwright + Chromium, ImageMagick (convert, montage).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
model=$1; anim=$2; angle=$3; out=$4; extra=$5; shift 5
tmp=$(mktemp -d)
files=()
for t in "$@"; do
  f="$tmp/t_${t}.png"
  node "$here/shot.mjs" "http://localhost:5173/Game/lab.html?model=$model&anim=$anim&light=studio&still&angle=$angle&time=$t$extra" "$f" 360 560 2000 > /dev/null
  convert "$f" -crop 360x440+0+120 +repage "$f"
  files+=("$f")
done
montage "${files[@]}" -tile x1 -geometry +2+0 "$out"
rm -rf "$tmp"
