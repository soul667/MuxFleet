"""Support `python -m muxfleet_agent` (used by the remote fallback launcher)."""

from .cli import main

if __name__ == "__main__":
    raise SystemExit(main())
