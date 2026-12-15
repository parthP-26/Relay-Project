#!/usr/bin/env bash
set -euo pipefail

npm ci --omit=dev
mkdir -p ./bin
curl -fsSL -o ./bin/dbmate https://github.com/amacneil/dbmate/releases/latest/download/dbmate-linux-amd64
chmod +x ./bin/dbmate
