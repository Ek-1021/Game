#!/bin/bash
# Lab model sheet: one frozen frame (time 0.3 s) from several camera angles, side by side.
# Usage: sheet.sh <model> <anim> <light> <out.png> "<extra query, e.g. &cam=close>" [angles...]
# Needs: dev server on :5173 (npm run dev), Playwright + Chromium, ImageMagick (montage).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
model=$1; anim=$2; light=$3; out=$4; extra=${5:-}; shift 5 || shift $#
angles=${*:-0 90 180 300}
tmp=$(mktemp -d)
files=()
for a in $angles; do
  f="$tmp/s_${a}.png"
  node "$here/shot.mjs" "http://localhost:5173/Game/lab.html?model=$model&anim=$anim&light=$light&still&angle=$a&time=0.3$extra" "$f" 480 640 2200 > "$tmp/log_$a.txt"
  files+=("$f")
done
montage "${files[@]}" -tile x1 -geometry +2+0 "$out"
cat "$tmp"/log_*.txt | grep -v "ReadPixels\|^\[\]$\|^\[$\|^\]$" | sort -u | head -5 || true
rm -rf "$tmp"
