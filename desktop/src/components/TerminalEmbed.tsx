import { useRef } from "react";
import { Badge, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconRefresh, IconTerminal2, IconX } from "@tabler/icons-react";
import { useTerminalSession, type TerminalStatus } from "../lib/useTerminal";

const STATUS_LABEL: Record<TerminalStatus, string> = {
  connecting: "Connecting",
  connected: "Connected",
  error: "Error",
  closed: "Closed",
};

/**
 * Slim embeddable terminal: attaches to (or creates) a shell tmux session on
 * the given host. Meant to be docked inside other views (notes, chat).
 */
export function TerminalEmbed({
  server,
  session,
  title,
  height = 220,
  onClose,
}: {
  server: string;
  session: string;
  title?: string;
  height?: number;
  onClose?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { status, error, retry } = useTerminalSession(containerRef, server, session, {
    ensureShell: true,
  });

  return (
    <div className="terminal-embed">
      <Group className="terminal-embed-header" justify="space-between" px="sm" py={3} wrap="nowrap">
        <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconTerminal2 size={13} />
          <Text size="xs" fw={600} truncate>
            {title ?? `${server} shell`}
          </Text>
          <Text size="xs" c="dimmed" ff="monospace" truncate>
            {server}:{session}
          </Text>
          <Badge size="xs" variant="light">
            {STATUS_LABEL[status]}
          </Badge>
        </Group>
        <Group gap={4} wrap="nowrap">
          {status === "error" && (
            <Tooltip label="Retry connection" withArrow>
              <button type="button" className="icon-btn" onClick={retry} aria-label="Retry terminal">
                <IconRefresh size={13} />
              </button>
            </Tooltip>
          )}
          {onClose && (
            <Tooltip label="Close terminal" withArrow>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close terminal">
                <IconX size={13} />
              </button>
            </Tooltip>
          )}
        </Group>
      </Group>
      <Box
        ref={containerRef}
        style={{
          background: "#121212",
          height,
          overflow: "hidden",
          padding: 8,
          borderRadius: "0 0 8px 8px",
        }}
      />
      {status === "error" && (
        <Text size="xs" c="orange" px="sm" py={4} style={{ background: "rgba(180,120,40,0.12)" }}>
          {error ?? "Terminal failed to open. Retry after the host connects (check Servers in the sidebar)."}
        </Text>
      )}
    </div>
  );
}
