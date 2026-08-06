#!/bin/bash
# Start the MuxFleet sync server in the background (no root needed).
cd /home/ubuntu/muxfleet-sync
setsid nohup python3 server.py >> server.log 2>&1 &
