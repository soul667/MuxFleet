// Shared xterm lifecycle for terminal components: connects to a Tauri PTY
// session (tmux attach local / ssh -tt remote), forwards input/resize, and
// reports status. Used by TerminalPane (task preview) and TerminalEmbed
// (docks inside notes / chat).

import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { createChannel, invoke } from "./ipc";

type TerminalChunk = ArrayBuffer | Uint8Array | number[];

export type TerminalStatus = "connecting" | "connected" | "error" | "closed";

export interface TerminalSession {
  status: TerminalStatus;
  error: string | null;
  retry: () => void;
}

function toBytes(chunk: TerminalChunk): Uint8Array {
  if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk);
  if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  return Uint8Array.from(chunk);
}

export function useTerminalSession(
  containerRef: React.RefObject<HTMLDivElement | null>,
  server: string,
  session: string,
  options?: { ensureShell?: boolean },
): TerminalSession {
  const terminalIdRef = useRef<number | null>(null);
  const pendingInputRef = useRef<string[]>([]);
  const pendingResizeRef = useRef<{ cols: number; rows: number } | null>(null);
  const [status, setStatus] = useState<TerminalStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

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
      theme: { background: "#101216", cursor: "#d9e1f2", foreground: "#d9e1f2" },
    });

    const markClosed = () => {
      if (disposed) return;
      terminalIdRef.current = null;
      setStatus("closed");
      terminal.write("\r\n\x1b[90m[terminal closed]\x1b[0m\r\n");
    };

    const reportError = (reason: unknown) => {
      if (disposed) return;
      const message = reason instanceof Error ? reason.message : String(reason);
      if (/broken pipe|connection closed|connection reset|closed/i.test(message)) {
        markClosed();
        return;
      }
      setStatus("error");
      setError(message);
      terminal.write(`\r\n\x1b[31m[terminal error] ${message}\x1b[0m\r\n`);
    };

    const sendInput = (data: string) => {
      const id = terminalIdRef.current;
      if (id === null) {
        pendingInputRef.current.push(data);
        return;
      }
      void invoke("terminal_write", { id, data: Array.from(new TextEncoder().encode(data)) }).catch(
        reportError,
      );
    };

    const sendResize = (cols: number, rows: number) => {
      pendingResizeRef.current = { cols, rows };
      const id = terminalIdRef.current;
      if (id === null) return;
      void invoke("terminal_resize", { id, cols, rows }).catch(reportError);
    };

    const fitTerminal = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      const cols = Math.max(40, Math.floor((width - 24) / 7.8));
      const rows = Math.max(6, Math.floor((height - 16) / 18));
      terminal.resize(cols, rows);
    };

    terminal.open(container);
    const inputSubscription = terminal.onData(sendInput);
    const resizeSubscription = terminal.onResize(({ cols, rows }) => sendResize(cols, rows));
    const resizeObserver = new ResizeObserver(fitTerminal);
    resizeObserver.observe(container);
    window.setTimeout(fitTerminal, 0);

    const channel = createChannel<TerminalChunk>((chunk) => {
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
        if (options?.ensureShell) {
          await invoke("ensure_shell", { server, session }).catch(() => undefined);
        }
        const id = await invoke<number>("open_terminal", { server, session, onEvent: channel });
        if (disposed) {
          await invoke("terminal_close", { id }).catch(() => undefined);
          return;
        }
        terminalIdRef.current = id;
        setStatus("connected");
        setError(null);
        const pendingResize = pendingResizeRef.current;
        if (pendingResize) await invoke("terminal_resize", { id, ...pendingResize }).catch(reportError);
        for (const data of pendingInputRef.current.splice(0)) {
          await invoke("terminal_write", { id, data: Array.from(new TextEncoder().encode(data)) }).catch(
            reportError,
          );
        }
      } catch (reason) {
        reportError(reason);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, session, tick]);

  return { status, error, retry: () => setTick((value) => value + 1) };
}
