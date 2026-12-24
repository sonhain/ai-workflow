#!/usr/bin/env bash
# Backward-compat wrapper. Canonical entrypoint:
#   skills/engineering/harness/scripts/harness.sh
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
exec bash "${root}/skills/engineering/harness/scripts/harness.sh" "$@"
