#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  preview) suffix=-preview ;;
  production) suffix="" ;;
  *) echo "Expected preview or production" >&2; exit 2 ;;
esac

# Deploy the exact build tested on the preview hosts. Domain bindings are managed
# separately so the Actions token doesn't need permission to change DNS.
site="mitchellhynes${suffix}"
jester="jestersprivilege${suffix}"
yarn wrangler deploy --config wrangler.site.jsonc --name "$site"
yarn wrangler deploy --config wrangler.jester.jsonc --name "$jester"
node .github/scripts/verify-cloudflare.mjs \
  "https://${site}.otherness-bugs.workers.dev" \
  "https://${jester}.otherness-bugs.workers.dev"
