# Local opencode server for chat workspaces

The MuxFleet chat workspace can bridge a local headless opencode server so
real opencode sessions appear in the conversation GUI.

## Start

```bash
bash deploy/opencode-server/start.sh
```

This runs (as the current user):

```bash
OPENCODE_SERVER_PASSWORD=muxfleet opencode serve \
  --port 37665 --hostname 127.0.0.1 \
  --cors "tauri://localhost" --cors "http://localhost:1420"
```

- Endpoint: `http://127.0.0.1:37665`
- Basic auth: user `opencode`, password `muxfleet`
- Log: `/tmp/opencode-serve.log`

## Check it is up

```bash
curl -s -u opencode:muxfleet http://127.0.0.1:37665/global/health
# {"healthy":true,"version":"1.18.10"}

curl -s -u opencode:muxfleet http://127.0.0.1:37665/session
```

## What the desktop app does

Open the `opencode-chat` workspace. The chat pane probes the endpoint:

- **Reachable** – switches to opencode mode: pick any opencode session,
  browse its messages (user/assistant bubbles + tool blocks), and send new
  prompts via `POST /session/:id/message`.
- **Unreachable** – falls back to the local JSONL session
  (`~/.muxfleet/chat/<workspace>.jsonl`), which also accepts codex-style
  event streams.

## API used (opencode server)

| Method | Path                    | Purpose              |
| ------ | ----------------------- | -------------------- |
| GET    | `/global/health`        | Probe                |
| GET    | `/session`              | List sessions        |
| GET    | `/session/:id/message`  | Fetch messages/parts |
| POST   | `/session/:id/message`  | Send a prompt        |

## Stop

```bash
pkill -f "opencode serve"
```
