#!/bin/sh
# PLUG is zero-dependency Node. Nothing to install.
# This script only verifies the runtime.
set -e
node --version
mkdir -p data/archive data/receipts
echo "PLUG ready. Start with: node server.js"
