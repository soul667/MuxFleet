# MuxFleet sync server (Markdown-only)

Zero-dependency sync service for MuxFleet **Markdown docs**. It intentionally
has no YAML, chat, settings, or runtime-state endpoints: the only mutable
resource is each workspace's collection of `.md` files.

Deployed at:

```text
http://111.230.201.63:26007
```

## Layout

```text
deploy/sync-server/
├── server.py    # stdlib-only REST server (runs as `ubuntu`)
├── start.sh     # background launcher used by the @reboot crontab
└── README.md    # this file
```

On the server everything lives under `/home/ubuntu/muxfleet-sync/`:

```text
/home/ubuntu/muxfleet-sync/
├── server.py          # same file as deploy/sync-server/server.py
├── start.sh           # same file as deploy/sync-server/start.sh
├── server.log         # stdout/stderr of the running service
└── workspaces/
    └── <name>/        # one directory per workspace
        ├── index.md
        └── guide/
            └── setup.md
```

Non-Markdown files placed next to the Markdown files are left alone but are
never listed, transmitted, or overwritten by the API.

## API

| Method | Path                            | Body                           | Description                         |
| ------ | ------------------------------- | ------------------------------ | ----------------------------------- |
| GET    | `/health`                       | –                              | `{"ok": true, "service": "muxfleet-markdown-sync"}` |
| GET    | `/workspaces`                   | –                              | List workspace names                |
| GET    | `/workspaces/:name/markdown`    | –                              | All Markdown files of a workspace   |
| PUT    | `/workspaces/:name/markdown`    | `{"workspace", "files": [{path, content}]}` | Replace the workspace's Markdown files |
| DELETE | `/workspaces/:name/markdown`    | –                              | Remove every Markdown file of the workspace |

PUT is a full snapshot: files missing from the payload are removed. Only
`.md` files are accepted; paths must be relative, must not contain `..`, `\`,
or empty segments, and must stay inside the workspace directory. Bodies are
limited to 20 MiB, individual files to 5 MiB, and 1000 files per workspace.

Optional auth: set `SYNC_TOKEN` in the environment; requests must then send
`Authorization: Bearer <token>`.

## Deployment & maintenance

Login (key-based auth, user `ubuntu`):

```bash
ssh ubuntu@111.230.201.63
```

### First-time deploy

```bash
mkdir -p ~/muxfleet-sync/workspaces
# copy files from this repo
scp deploy/sync-server/server.py deploy/sync-server/start.sh ubuntu@111.230.201.63:~/muxfleet-sync/
chmod +x ~/muxfleet-sync/start.sh
~/muxfleet-sync/start.sh
# verify locally, then from outside
curl -s http://127.0.0.1:26007/health
curl -s http://111.230.201.63:26007/health
```

### Auto-start on reboot

The service uses a **user crontab** (no root/sudo needed). To install or
refresh the entry:

```bash
(crontab -l 2>/dev/null | grep -v muxfleet-sync; \
 echo "@reboot /bin/bash /home/ubuntu/muxfleet-sync/start.sh") | crontab -
crontab -l | grep muxfleet
```

### Restart / logs

```bash
pkill -f "server.py" || true            # stop
~/muxfleet-sync/start.sh                # start
tail -f ~/muxfleet-sync/server.log      # logs
```

### Upgrading the service

```bash
# from a machine with this repo checked out
scp deploy/sync-server/server.py ubuntu@111.230.201.63:~/muxfleet-sync/server.py
# on the server
pkill -f "server.py"; ~/muxfleet-sync/start.sh
```

### Backup & restore

Workspaces are plain Markdown trees under `~/muxfleet-sync/workspaces/`:

```bash
# backup
tar czf muxfleet-sync-backup-$(date +%F).tgz -C ~/muxfleet-sync workspaces
# restore
tar xzf muxfleet-sync-backup-*.tgz -C ~/muxfleet-sync
```

## Troubleshooting

- **Port not reachable from outside:** confirm the service answers on
  `127.0.0.1`, then check the cloud provider security group / firewall allows
  TCP 26007 (Tencent Cloud: 安全组 inbound rules). `ufw` is not enabled on
  the box.
- **`{"error":"invalid json body"}`:** the client must send `Content-Type:
  application/json` with a JSON body containing `files` (a list of
  `{path, content}` objects).
- **401s:** a `SYNC_TOKEN` is set on the server but the client token does not
  match (see desktop Settings → Cloud sync → API token).

## Tests

```bash
python3 tests/test_sync_server.py
```
