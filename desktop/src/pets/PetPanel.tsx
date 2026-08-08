// PetPanel: the workspace pet management view. Left column lists the pets of
// the current workspace (adopt / rename / set state / release); the main
// area renders the Three.js diorama.

import { useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconPaw, IconX } from "@tabler/icons-react";
import { extensionManager } from "../extensions";
import { useWorkspacePets } from "./workspacePets";
import { PetScene } from "./PetScene";
import type { PetInstance } from "./types";

const STATE_LABELS = {
  auto: "Auto",
  working: "Work",
  resting: "Rest",
} as const;

function speciesTitle(speciesId: string): string {
  const def = extensionManager.getPet(speciesId);
  return def?.title ?? speciesId;
}

function PetRow({ pet, workspace }: { pet: PetInstance; workspace: string }) {
  const [draft, setDraft] = useState(pet.name);
  const rename = useWorkspacePets((s) => s.rename);
  const setState = useWorkspacePets((s) => s.setState);
  const remove = useWorkspacePets((s) => s.remove);

  const commitRename = () => {
    const value = draft.trim();
    if (value && value !== pet.name) rename(workspace, pet.uid, value);
    else setDraft(pet.name);
  };

  return (
    <Group gap="xs" wrap="nowrap" className="pet-row" style={{ width: "100%" }}>
      <IconPaw size={14} color={petStateColor(pet.state)} style={{ flexShrink: 0 }} />
      <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
        <TextInput
          size="xs"
          variant="unstyled"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commitRename}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              commitRename();
              event.currentTarget.blur();
            }
          }}
          aria-label="Pet name"
          styles={{ input: { fontWeight: 600, paddingInline: 4 } }}
        />
        <Text size="xs" c="dimmed" style={{ paddingInline: 4 }} truncate>
          {speciesTitle(pet.speciesId)}
        </Text>
        <SegmentedControl
          size="xs"
          value={pet.state}
          onChange={(value) => setState(workspace, pet.uid, value as PetInstance["state"])}
          data={[
            { label: STATE_LABELS.auto, value: "auto" },
            { label: STATE_LABELS.working, value: "working" },
            { label: STATE_LABELS.resting, value: "resting" },
          ]}
          style={{ width: "100%" }}
        />
      </Stack>
      <Tooltip label="Release" withArrow>
        <ActionIcon
          size="sm"
          variant="subtle"
          color="red"
          onClick={() => remove(workspace, pet.uid)}
          aria-label="Release pet"
        >
          <IconX size={13} />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}

function petStateColor(state: PetInstance["state"]): string {
  if (state === "working") return "#2dd4bf";
  if (state === "resting") return "#93a4bd";
  return "#f5c542";
}

export function PetPanel({ workspace }: { workspace: string }) {
  const pets = useWorkspacePets((s) => s.persisted[workspace]) ?? [];
  const adopt = useWorkspacePets((s) => s.adopt);
  const species = extensionManager.listPets();
  const [speciesId, setSpeciesId] = useState<string | null>(species[0]?.id ?? null);

  return (
    <Group gap={0} wrap="nowrap" className="pet-panel" style={{ height: "100%" }}>
      <Stack gap="sm" p="sm" className="pet-sidebar" style={{ width: 264, flexShrink: 0, overflowY: "auto" }}>
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm" fw={700}>
            Pets
          </Text>
          <Badge size="xs" variant="light" color="teal">
            {pets.length}
          </Badge>
        </Group>
        <Text size="xs" c="dimmed">
          They rest while idle and work while your tasks are running. Click a
          pet in the scene to cycle its state.
        </Text>

        {pets.length === 0 ? (
          <Stack gap="xs" mt="sm">
            <Text size="xs" c="dimmed">
              No pets in this workspace yet. Adopt one:
            </Text>
            <Select
              size="xs"
              data={species.map((spec) => ({ label: spec.title, value: spec.id }))}
              value={speciesId}
              onChange={setSpeciesId}
              searchable
              aria-label="Pet species"
            />
            <Button
              size="xs"
              leftSection={<IconPaw size={13} />}
              onClick={() => speciesId && adopt(workspace, speciesId)}
            >
              Adopt
            </Button>
          </Stack>
        ) : (
          <>
            <Stack gap="xs" mt="sm" style={{ flex: 1 }}>
              {pets.map((pet) => (
                <PetRow key={pet.uid} pet={pet} workspace={workspace} />
              ))}
            </Stack>
            <Group gap="xs" wrap="nowrap">
              <Select
                size="xs"
                style={{ flex: 1 }}
                data={species.map((spec) => ({ label: spec.title, value: spec.id }))}
                value={speciesId}
                onChange={setSpeciesId}
                searchable
                aria-label="Pet species"
              />
              <Button
                size="xs"
                variant="light"
                leftSection={<IconPaw size={13} />}
                onClick={() => speciesId && adopt(workspace, speciesId)}
              >
                Adopt
              </Button>
            </Group>
          </>
        )}
      </Stack>
      <div className="pet-stage" style={{ flex: 1, minWidth: 0, height: "100%" }}>
        <PetScene workspace={workspace} />
      </div>
    </Group>
  );
}
