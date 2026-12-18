#!/usr/bin/bash
set -euo pipefail

if [[ " $* " == *" --replSet "* ]]; then
  key_file=/tmp/retailiq-mongodb-keyfile
  openssl rand -base64 756 > "$key_file"
  chown mongodb:mongodb "$key_file"
  chmod 400 "$key_file"
  set -- "$@" --keyFile "$key_file"
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
