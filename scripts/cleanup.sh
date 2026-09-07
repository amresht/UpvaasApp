#!/usr/bin/env bash
#
# cleanup.sh - Wrapper script forwarding to storage_cleanup.sh
#

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$SCRIPT_DIR/storage_cleanup.sh" "$@"
