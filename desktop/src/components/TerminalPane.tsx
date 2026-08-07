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
import { useTerminalSession } from "../lib/useTerminal";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function TerminalPane({
  server,
  session,
  title,
  onClose,
}: {
  server: string;
  session: string;
  title: string;
  onClose: () => void;
}) {
  const paneRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { status } = useTerminalSession(containerRef, server, session);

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
