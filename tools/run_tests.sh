#!/bin/bash
# Runs all the tests:
#   tests/*.test.mjs except browser.test.mjs
#                           - unit tests (Node.js only)
#   tests/browser.test.mjs  - the page in headless Chromium (needs
#                             playwright-core, installed here in
#                             tools/node_modules, and a Chromium/Chrome
#                             browser; skipped if unavailable)
# Requires Node.js 20 or later and Python 3.
#
# Usage: tools/run_tests.sh [--no-browser]
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" != "--no-browser" ] && [ ! -d tools/node_modules/playwright-core ]; then
    echo "Installing playwright-core for the browser tests..."
    (cd tools && npm install --silent --no-audit --no-fund) || echo "(couldn't install it: browser tests will be skipped)"
fi

# The browser tests use the built script (as the site does)
python3 tools/build.py

FILES=()
for f in tests/*.test.mjs; do
    if [ "$f" != "tests/browser.test.mjs" ]; then
        FILES+=("$f")
    fi
done
if [ "${1:-}" != "--no-browser" ] && [ -f tests/browser.test.mjs ]; then
    FILES+=(tests/browser.test.mjs)
fi
node --test --test-concurrency=1 "${FILES[@]}"
