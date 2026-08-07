import { useRef } from "react";
import { Badge, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconTerminal2, IconX } from "@tabler/icons-react";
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
  const { status } = useTerminalSession(containerRef, server, session, { ensureShell: true });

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
        {onClose && (
          <Tooltip label="Close terminal" withArrow>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close terminal">
              <IconX size={13} />
            </button>
          </Tooltip>
        )}
      </Group>
      <Box
        ref={containerRef}
        style={{
          background: "#101216",
          height,
          overflow: "hidden",
          padding: 8,
          borderRadius: "0 0 8px 8px",
        }}
      />
    </div>
  );
}
