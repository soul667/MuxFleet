#!/bin/bash
# Start a local headless opencode server for MuxFleet chat workspaces.
#
# The desktop app's chat workspace probes http://127.0.0.1:37665 and, when
# reachable, bridges real opencode sessions into the conversation GUI.
#
# Credentials (fixed for this single-user setup):
#   user: opencode   pass: muxfleet
#
# Usage:
#   bash deploy/opencode-server/start.sh

OPENCODE_SERVER_PASSWORD=muxfleet \
  nohup opencode serve \
    --port 37665 \
    --hostname 127.0.0.1 \
    --cors "tauri://localhost" \
    --cors "http://localhost:1420" \
    >> /tmp/opencode-serve.log 2>&1 &

echo "opencode server starting on http://127.0.0.1:37665 (log: /tmp/opencode-serve.log)"
