# MuxFleet Third-Party Notices

MuxFleet is released under the GNU Affero General Public License v3.0
(see `LICENSE`). This document lists the third-party projects whose
core capabilities are integrated into MuxFleet, together with their
licenses, pinned upstream commits and the files/areas that derive from
them. Where the upstream license requires it (AGPL), the corresponding
source code remains available at the pinned commit listed below.

## Design and protocol references

These projects were studied as design references. No code was copied
verbatim; their architecture informed the provider/session/event model
and the UI patterns in MuxFleet.

| Project | License | Pinned commit |
| --- | --- | --- |
| [slopus/happy](https://github.com/slopus/happy) | MIT | `2c8ecacc19f14abd81111a4605ac8c7f6bedb7e1` |
| [siteboon/claudecodeui](https://github.com/siteboon/claudecodeui) | AGPL-3.0 | `f0dca2d5e79c225f599e697bf9b55e839b152b78` |
| [winfunc/opcode](https://github.com/winfunc/opcode) | AGPL-3.0 | `70c16d8a4910db48cd9684aeacdd431caefd7d71` |
| [graykode/abtop](https://github.com/graykode/abtop) | MIT | `148f64d04663181850519fb36e3c2ca84a9136a6` |

## Codex Desktop

OpenAI's official Codex Desktop (frontend, icons, brand assets) is
proprietary and is **not** used by MuxFleet. MuxFleet only references the
independent MIT-licensed project below for desktop-session concepts
(Unix socket transport, persistent status, remote control, replay):

| Project | License | Pinned commit |
| --- | --- | --- |
| [ilysenko/codex-desktop-linux](https://github.com/ilysenko/codex-desktop-linux) | MIT | `d48fa56a712a9a2635e984c6f384b01a498a4d31` |

## Where each capability is used

- **Happy (MIT)** — Codex app-server style bidirectional JSON-RPC design
  (thread/turn/item identifiers, approval, resume/fork/rollback,
  offline stubs, background reconnect, event sequence numbers and
  replay). Implemented natively in `desktop/src-tauri`.
- **claudecodeui (AGPL-3.0)** — Provider registry capability surfaces
  (`runtime`, `models`, `auth`, `mcp`, `skills`, `sessions`,
  `sessionSynchronizer`) and the session/run event replay model.
- **opcode (AGPL-3.0)** — MCP integration, custom agents, usage
  dashboard, checkpoint/timeline, zstd + SHA-256 storage design.
- **abtop (MIT)** — CPU/RAM/load, process tree, ports, token/context and
  rate-limit monitoring for agent sessions.
- **codex-desktop-linux (MIT)** — User-private Unix socket transport,
  persistent status, notification actions, remote control and
  record/replay for a desktop agent session.

Under AGPL-3.0, the corresponding source of any modified or network-
served combination of the AGPL components is available in this
repository (and, when required by section 13, from the network service
itself). If you believe an attribution is missing or incorrect, please
open an issue so it can be corrected.
