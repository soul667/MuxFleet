import { useEffect, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Card,
  Group,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconMaximize,
  IconMinimize,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { Channel } from "@tauri-apps/api/core";
import { invoke } from "../lib/ipc";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Terminal } from "@xterm/xterm";

type TerminalChunk = ArrayBuffer | Uint8Array | number[];

interface TerminalPaneProps {
  server: string;
  session: string;
  title: string;
  onClose: () => void;
}

function toBytes(chunk: TerminalChunk): Uint8Array {
  if (chunk instanceof ArrayBuffer) {
    return new Uint8Array(chunk);
  }
  if (ArrayBuffer.isView(chunk)) {
    return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  }
  return Uint8Array.from(chunk);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function TerminalPane({ server, session, title, onClose }: TerminalPaneProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalIdRef = useRef<number | null>(null);
  const pendingInputRef = useRef<string[]>([]);
  const pendingResizeRef = useRef<{ cols: number; rows: number } | null>(null);
  const [status, setStatus] = useState<"connecting" | "connected" | "error" | "closed">("connecting");
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const window = getCurrentWindow();
    let disposed = false;
    const onResized = window.onResized(() => {
      void window
        .isFullscreen()
        .then((fullscreen) => {
          if (!disposed) setIsFullscreen(fullscreen);
        })
        .catch(() => undefined);
    });
    return () => {
      disposed = true;
      void onResized.then((unlisten) => unlisten());
    };
  }, []);

  const toggleFullscreen = async () => {
    const window = getCurrentWindow();
    try {
      const next = !(await window.isFullscreen());
      await window.setFullscreen(next);
      setIsFullscreen(next);
    } catch (error) {
      console.error("fullscreen failed", error);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    const terminal = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontFamily: "'SFMono-Regular', Menlo, Monaco, Consolas, monospace",
      fontSize: 13,
      scrollback: 5000,
      theme: {
        background: "#101216",
        cursor: "#d9e1f2",
        foreground: "#d9e1f2",
      },
    });

    const markClosed = () => {
      if (disposed) return;
      terminalIdRef.current = null;
      setStatus("closed");
      terminal.write("\r\n\x1b[90m[terminal closed]\x1b[0m\r\n");
    };

    const reportError = (error: unknown) => {
      if (disposed) return;
      const message = errorText(error);
      if (/broken pipe|connection closed|connection reset|closed/i.test(message)) {
        markClosed();
        return;
      }
      setStatus("error");
      terminal.write(`\r\n\x1b[31m[terminal error] ${message}\x1b[0m\r\n`);
    };

    const sendInput = (data: string) => {
      const id = terminalIdRef.current;
      if (id === null) {
        pendingInputRef.current.push(data);
        return;
      }
      void invoke("terminal_write", {
        id,
        data: Array.from(new TextEncoder().encode(data)),
      }).catch(reportError);
    };

    const sendResize = (cols: number, rows: number) => {
      const size = { cols, rows };
      pendingResizeRef.current = size;
      const id = terminalIdRef.current;
      if (id === null) return;
      void invoke("terminal_resize", { id, cols, rows }).catch(reportError);
    };

    const fitTerminal = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      const cols = Math.max(40, Math.floor((width - 24) / 7.8));
      const rows = Math.max(12, Math.floor((height - 24) / 18));
      terminal.resize(cols, rows);
    };

    terminal.open(container);
    const inputSubscription = terminal.onData(sendInput);
    const resizeSubscription = terminal.onResize(({ cols, rows }) => {
      sendResize(cols, rows);
    });
    const resizeObserver = new ResizeObserver(fitTerminal);
    resizeObserver.observe(container);
    window.setTimeout(fitTerminal, 0);

    const channel = new Channel<TerminalChunk>((chunk) => {
      if (disposed) return;
      const bytes = toBytes(chunk);
      if (bytes.byteLength === 0) {
        markClosed();
        return;
      }
      terminal.write(bytes);
    });

    const open = async () => {
      try {
        const id = await invoke<number>("open_terminal", {
          server,
          session,
          onEvent: channel,
        });
        if (disposed) {
          await invoke("terminal_close", { id }).catch(() => undefined);
          return;
        }

        terminalIdRef.current = id;
        setStatus("connected");

        const pendingResize = pendingResizeRef.current;
        if (pendingResize) {
          await invoke("terminal_resize", { id, ...pendingResize });
        }
        const pendingInput = pendingInputRef.current.splice(0);
        for (const data of pendingInput) {
          await invoke("terminal_write", {
            id,
            data: Array.from(new TextEncoder().encode(data)),
          });
        }
      } catch (error) {
        reportError(error);
      }
    };
    void open();

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      inputSubscription.dispose();
      resizeSubscription.dispose();
      terminal.dispose();
      const id = terminalIdRef.current;
      if (id !== null) {
        void invoke("terminal_close", { id }).catch(() => undefined);
      }
    };
  }, [server, session]);

  const statusLabel =
    status === "connected" ? "Connected" : status === "error" ? "Error" : status === "closed" ? "Closed" : "Connecting";
  const statusColor = "gray";

  return (
    <Card
      ref={paneRef}
      className="glass-card terminal-pane"
      withBorder
      padding="xs"
      radius="md"
      data-fullscreen={isFullscreen || undefined}
    >
      <Group justify="space-between" mb="xs">
        <Group gap="xs">
          <IconTerminal2 size={16} />
          <Text size="sm" fw={600}>
            {title}
          </Text>
          <Text size="xs" c="dimmed" ff="monospace">
            {server}:{session}
          </Text>
          <Badge size="xs" color={statusColor} variant="light">
            {statusLabel}
          </Badge>
        </Group>
        <Group gap={4}>
          <Tooltip label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            >
              {isFullscreen ? <IconMinimize size={16} /> : <IconMaximize size={16} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Close terminal">
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={onClose}
              aria-label="Close terminal"
            >
              <IconX size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      <Box
        ref={containerRef}
        style={{
          background: "#101216",
          borderRadius: 6,
          height: isFullscreen ? "calc(100vh - 64px)" : 360,
          overflow: "hidden",
          padding: 12,
        }}
      />
    </Card>
  );
}
