#!/bin/bash
# Builds one tested version of TokenPulse in a temporary clone. The user's own clone and the running app are untouched.
# Usage: update-build.sh <git url> <version> <work folder> <commit the running app was built from>
set -euo pipefail
url=$1 version=$2 work=$3 installed=$4
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=20}"
fail() { echo "UPDATE-ERROR: $1"; exit 1; }

for tool in git npm node; do command -v "$tool" >/dev/null || fail "$tool is not installed on this Mac."; done
rm -rf "$work"
mkdir -p "$work"
git clone --quiet --single-branch --branch main -- "$url" "$work/source" || fail "Could not download the source. Check your Git access."
cd "$work/source"

# Only code merged to main may be installed, and never code older than the running app.
commit=$(git rev-parse --quiet --verify "refs/tags/v$version^{commit}") || fail "Version $version was not found."
git merge-base --is-ancestor "$commit" origin/main || fail "Version $version is not on the main branch."
if [ -n "$installed" ]; then
  git merge-base --is-ancestor "$installed" "$commit" 2>/dev/null || fail "This Mac runs code that version $version does not include."
fi
git checkout --quiet --detach "$commit"

npm ci --no-audit --no-fund || fail "Could not install the build tools."
npm run pack:mac || fail "The build failed."
app=$(find release -maxdepth 3 -name "TokenPulse.app" -type d 2>/dev/null | head -1)
[ -n "$app" ] || fail "The build produced no app."
built=$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist") || fail "The build produced no app."
[ "$built" = "$version" ] || fail "The build is labelled $built, not $version."
mv "$app" "$work/TokenPulse.app"
cd "$work"
rm -rf "$work/source"
