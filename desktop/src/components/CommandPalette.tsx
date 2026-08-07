import { useEffect, useMemo, useRef, useState } from "react";
import { Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { IconCommand, IconTerminal2 } from "@tabler/icons-react";
import { extensionManager } from "../extensions";
import type { CommandDefinition } from "../extensions/types";

export function CommandPalette() {
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpened((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (opened) {
      setQuery("");
      setError(null);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [opened]);

  const commands = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = extensionManager.listCommands();
    if (!q) return all;
    return all.filter((command) =>
      `${command.title} ${command.category ?? ""} ${command.id}`.toLowerCase().includes(q),
    );
  }, [query]);

  const run = async (command: CommandDefinition) => {
    setError(null);
    try {
      await extensionManager.runCommand(command.id);
      setOpened(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <>
      <button
        type="button"
        className="icon-btn"
        onClick={() => setOpened(true)}
        aria-label="Command palette"
        title="Commands (⌘K)"
      >
        <IconCommand size={15} />
      </button>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Commands" centered size="sm" radius="md">
        <TextInput
          ref={inputRef}
          placeholder="Search commands… (⌘K)"
          leftSection={<IconTerminal2 size={14} />}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && commands[0]) void run(commands[0]);
          }}
          data-autofocus
        />
        {error && (
          <Text size="xs" c="red" mt="xs">
            {error}
          </Text>
        )}
        <Stack gap={2} mt="sm" style={{ maxHeight: 320, overflowY: "auto" }}>
          {commands.length === 0 && (
            <Text size="xs" c="dimmed" p="sm">
              No commands match.
            </Text>
          )}
          {commands.map((command) => (
            <Group
              key={command.id}
              gap={6}
              className="doc-tree-row"
              wrap="nowrap"
              onClick={() => void run(command)}
            >
              <IconTerminal2 size={13} />
              <Text size="xs" fw={600} truncate>
                {command.title}
              </Text>
              {command.category && (
                <Text size="xs" c="dimmed" truncate>
                  {command.category}
                </Text>
              )}
              <Text size="xs" c="dimmed" truncate style={{ marginLeft: "auto" }}>
                {command.id}
              </Text>
            </Group>
          ))}
        </Stack>
      </Modal>
    </>
  );
}
