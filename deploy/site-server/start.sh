#!/bin/bash
# Start the MuxFleet site server in the background (no root needed).
# Optional env overrides: MUXFLEET_SITE_ROOT, PORT, SITE_TOKEN
cd "$(dirname "$0")"
mkdir -p sites
if command -v setsid >/dev/null 2>&1; then
  setsid nohup python3 server.py >> server.log 2>&1 &
else
  nohup python3 server.py >> server.log 2>&1 &
fi
echo "muxfleet-site-server started (pid $!)"
