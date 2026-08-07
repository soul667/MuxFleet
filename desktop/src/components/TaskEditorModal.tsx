import { useEffect, useState } from "react";
import { Button, Group, Modal, Switch, Text, TextInput } from "@mantine/core";

export interface TaskEditorValues {
  id: string;
  name: string;
  host: string;
  cwd: string;
  command: string;
  autostart: boolean;
}

export function TaskEditorModal({
  opened,
  initial,
  onClose,
  onSubmit,
}: {
  opened: boolean;
  initial: TaskEditorValues | null;
  onClose: () => void;
  onSubmit: (values: TaskEditorValues) => void;
}) {
  const [name, setName] = useState("");
  const [host, setHost] = useState("local");
  const [cwd, setCwd] = useState("~");
  const [command, setCommand] = useState("");
  const [autostart, setAutostart] = useState(false);

  useEffect(() => {
    if (opened) {
      setName(initial?.name ?? "");
      setHost(initial?.host ?? "local");
      setCwd(initial?.cwd ?? "~");
      setCommand(initial?.command ?? "");
      setAutostart(initial?.autostart ?? false);
    }
  }, [opened, initial]);

  const valid = name.trim().length > 0 && command.trim().length > 0;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={initial ? "Edit task" : "New task"}
      centered
      size="sm"
      radius="md"
    >
      <Text size="xs" c="dimmed" mb="sm">
        Tasks are stored in the workspace YAML and launched as tmux sessions on the target host.
      </Text>
      <TextInput
        label="Name"
        placeholder="training"
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
        data-autofocus
      />
      <Group grow mt="sm">
        <TextInput
          label="Host"
          placeholder="local"
          value={host}
          onChange={(event) => setHost(event.currentTarget.value)}
        />
        <TextInput
          label="Working directory"
          placeholder="~"
          value={cwd}
          onChange={(event) => setCwd(event.currentTarget.value)}
        />
      </Group>
      <TextInput
        label="Command"
        placeholder="uv run python train.py"
        value={command}
        onChange={(event) => setCommand(event.currentTarget.value)}
        mt="sm"
        onKeyDown={(event) => {
          if (event.key === "Enter" && valid) {
            submit();
          }
        }}
      />
      <Switch
        label="Auto-start when applying the workspace"
        checked={autostart}
        onChange={(event) => setAutostart(event.currentTarget.checked)}
        mt="sm"
        size="xs"
      />
      <Group justify="flex-end" mt="md">
        <Button variant="subtle" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!valid}
          onClick={submit}
        >
          {initial ? "Save" : "Create"}
        </Button>
      </Group>
    </Modal>
  );

  function submit() {
    onSubmit({
      id: initial?.id ?? "",
      name: name.trim(),
      host: host.trim() || "local",
      cwd: cwd.trim() || "~",
      command: command.trim(),
      autostart,
    });
    onClose();
  }
}
