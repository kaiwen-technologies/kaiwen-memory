#!/usr/bin/env bash
# Opens the release build of the desktop shell on the current X display and checks that the window appears and shows
# more than a blank page. Synthetic data; used by .github/workflows/desktop.yml under xvfb.
set -euo pipefail

binary=apps/desktop/src-tauri/target/release/kaiwen-memory-desktop
"$binary" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT

window=""
for _ in $(seq 1 60); do
  kill -0 "$pid" 2>/dev/null || { echo "the program ended early"; exit 1; }
  window=$(xwininfo -root -tree | awk '/Kaiwen Memory/ { print $1; exit }')
  [ -n "$window" ] && break
  sleep 1
done
[ -n "$window" ] || { echo "no window after 60 s"; exit 1; }

# a page that did not load has only a few colours; the overview has icons, text and a chart
for _ in $(seq 1 30); do
  colours=$(import -window "$window" png:- | identify -format '%k' png:-)
  if [ "$colours" -gt 100 ]; then
    echo "window $window shows $colours colours"
    exit 0
  fi
  sleep 1
done
echo "the window stayed blank ($colours colours)"
exit 1
