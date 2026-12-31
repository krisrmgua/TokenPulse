#!/bin/bash
# Replaces the app after it quits, then reopens it. Puts the previous app back if the new one does not start.
# Usage: update-swap.sh <pid of the running app> <new app> <installed app> <update folder> <version>
set -uo pipefail
pid=$1 new=$2 app=$3 dir=$4 version=$5
open=${TOKENPULSE_OPEN:-/usr/bin/open} wait=${TOKENPULSE_START_SECONDS:-90}
previous="$dir/previous/$(basename "$app")"
exe="$app/Contents/MacOS/$(/usr/bin/plutil -extract CFBundleExecutable raw "$app/Contents/Info.plist" 2>/dev/null || echo "TokenPulse")"
rm -f "$dir/started" "$dir/failed"

stopped() { for ((i = 0; i < $2 * 2; i++)); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.5; done; return 1; }
if ! stopped "$pid" 60; then
  echo "TokenPulse did not quit, so version $version was not installed." > "$dir/failed"
  exit 1
fi

restore() {
  rm -rf "$app"
  mv "$previous" "$app"
  echo "$1" > "$dir/failed"
  "$open" "$app"
  exit 1
}
rm -rf "$dir/previous"
mkdir -p "$dir/previous"
if ! mv "$app" "$previous"; then
  echo "Could not replace the app. Check permissions on its folder." > "$dir/failed"
  "$open" "$app"
  exit 1
fi
/usr/bin/ditto "$new" "$app" || restore "Could not copy version $version. The previous version was restored."
xattr -dr com.apple.quarantine "$app" 2>/dev/null || true
codesign --force --deep --sign - "$app" >/dev/null 2>&1 || true

"$open" "$app"
for ((i = 0; i < wait * 2; i++)); do
  if [ "$(cat "$dir/started" 2>/dev/null)" = "$version" ]; then
    rm -rf "$new"
    exit 0
  fi
  sleep 0.5
done
# Match the full executable path, so no other program is stopped.
for p in $(/bin/ps -axo pid=,command= | awk -v exe="$exe" '{pid = $1; sub(/^ *[0-9]+ +/, "")} index($0, exe) == 1 {print pid}'); do
  kill -9 "$p" 2>/dev/null
  stopped "$p" 5
done
restore "Version $version did not start. The previous version was restored."
