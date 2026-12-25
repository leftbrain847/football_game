#!/bin/bash
# build.sh <out dir>: the demo page with the dev hooks (window.__game) on, for play.mjs. Never published.
set -euo pipefail
cd "$(dirname "$0")/../.."
NODE_ENV=development npx vite build -c demo/vite.config.ts --mode development --outDir "$1" --emptyOutDir --minify false
