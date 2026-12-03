#!/bin/sh
# `make env`: creates .env from .env.example and replaces every placeholder with a fresh random secret.
# It never overwrites an existing .env and never prints the secrets.
set -e
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists: nothing changed (delete it first if you really want a new one)."
  exit 0
fi

hex() { openssl rand -hex "$1"; }

sed \
  -e "s/__RANDOM_HEX_32__/$(hex 32)/" \
  -e "s/__RANDOM_HEX_24__/$(hex 24)/" \
  -e "s/__RANDOM_HEX_16__/$(hex 16)/" \
  -e "s/__RANDOM_PASSWORD__/Jt-$(hex 12)!/" \
  .env.example > .env
chmod 600 .env

echo ".env created with random secrets."
echo "Next: paste FORTY_TWO_CLIENT_ID and FORTY_TWO_CLIENT_SECRET into .env (optional), then run: make"
echo "The super admins' starting password is SUPER_ADMIN_INITIAL_PASSWORD in .env."
