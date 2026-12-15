#!/usr/bin/env bash
set -euo pipefail

./bin/dbmate --migrations-dir db/migrations --no-dump-schema --wait up
exec node src/server.js
