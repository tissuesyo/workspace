#!/bin/sh
# Copies the version in this image into the module's volume, then serves every version there.
# Old versions stay, so open pages keep working and a rollback needs no build.
set -eu
for source in /release/*/*; do
  target="/srv/modules/${source#/release/}"
  if [ -d "$target" ]; then
    if ! diff -r "$source" "$target" >/dev/null; then
      echo "Refusing to start: $target is already published with different content. Use a new version." >&2
      exit 1
    fi
  else
    rm -rf "$target.partial"
    cp -r "$source" "$target.partial"
    mv "$target.partial" "$target"
  fi
done
exec nginx -g "daemon off;"
