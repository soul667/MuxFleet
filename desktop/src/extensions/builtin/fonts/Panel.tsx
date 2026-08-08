// Fonts panel: pick a source (Google Fonts / system), search families,
// download the chosen faces and apply them to the global UI / document roles.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  Modal,
  ScrollArea,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconDownload,
  IconEraser,
  IconSearch,
  IconTrash,
  IconTypography,
  IconX,
} from "@tabler/icons-react";
import { fontSources, sourceFor } from "./sources";
import { useFontsStore } from "./store";
import type { FontFamilyInfo, FontVariant } from "./types";

const WEIGHT_LABELS: Record<string, string> = {
  "100": "Thin",
  "200": "ExtraLight",
  "300": "Light",
  "400": "Regular",
  "500": "Medium",
  "600": "SemiBold",
  "700": "Bold",
  "800": "ExtraBold",
  "900": "Black",
};

function variantLabel(variant: { weight: string; style: string }): string {
  const base = WEIGHT_LABELS[variant.weight] ?? `Weight ${variant.weight}`;
  return variant.style === "italic" ? `${base} Italic` : base;
}

function variantKey(variant: FontVariant): string {
  return `${variant.weight}|${variant.style}`;
}

const SAMPLE_TEXT = "MuxFleet 全局字体预览\nThe quick brown fox jumps over the lazy dog. 敏捷的棕色狐狸跳过懒狗。0123456789";

export function FontsPanel() {
  const config = useFontsStore((s) => s.config);
  const busy = useFontsStore((s) => s.busy);
  const error = useFontsStore((s) => s.error);
  const install = useFontsStore((s) => s.install);
  const installSystem = useFontsStore((s) => s.installSystem);
  const setRole = useFontsStore((s) => s.setRole);
  const remove = useFontsStore((s) => s.remove);
  const reset = useFontsStore((s) => s.reset);

  const [tab, setTab] = useState<string>("google");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FontFamilyInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [picker, setPicker] = useState<{ family: FontFamilyInfo; variants: FontVariant[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const source = sourceFor(tab);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      void runSearch(source.id, query);
    }, 300);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tab]);

  const runSearch = async (sourceId: string, value: string) => {
    setSearching(true);
    setSearchError(null);
    try {
      setResults(await sourceFor(sourceId).search(value));
    } catch (caught) {
      setSearchError(caught instanceof Error ? caught.message : String(caught));
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const installedFamilies = useMemo(
    () => config.installed.map((item) => ({ value: item.family, label: item.family })),
    [config.installed],
  );

  const openPicker = async (family: FontFamilyInfo) => {
    try {
      const variants = await source.variants(family.family);
      const defaults = new Set(
        variants
          .filter((variant) => variant.weight === "400" || variant.weight === "700")
          .map(variantKey),
      );
      setSelected(defaults);
      setPicker({ family, variants });
    } catch (caught) {
      setSearchError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const toggleVariant = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const confirmInstall = async () => {
    if (!picker) return;
    const chosen = picker.variants.filter((variant) => selected.has(variantKey(variant)));
    const family = picker.family.family;
    setPicker(null);
    if (chosen.length === 0) return;
    await install(family, chosen);
  };

  return (
    <Stack gap="sm" className="fonts-panel" style={{ flex: 1, minHeight: 0 }}>
      <ScrollArea style={{ flex: 1 }} scrollbarSize={6}>
        <Stack gap="sm" p="xs" style={{ maxWidth: 860 }}>
          <Card className="glass-card" withBorder radius="md" padding="sm">
            <Group justify="space-between" mb="xs">
              <Text size="xs" tt="uppercase" fw={700} c="dimmed">
                Applied fonts
              </Text>
              <Tooltip label="Reset to bundled default fonts" withArrow>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  color="red"
                  leftSection={<IconEraser size={12} />}
                  onClick={reset}
                >
                  Reset
                </Button>
              </Tooltip>
            </Group>
            <Group grow align="flex-start">
              <Select
                size="xs"
                label="UI font"
                placeholder="Default (Sarasa Gothic SC)"
                value={config.ui?.family ?? null}
                onChange={(value) => setRole("ui", value)}
                data={installedFamilies}
                searchable
                clearable
                comboboxProps={{ withinPortal: true }}
              />
              <Select
                size="xs"
                label="Document font"
                placeholder="Default (Sarasa Gothic SC)"
                value={config.doc?.family ?? null}
                onChange={(value) => setRole("doc", value)}
                data={installedFamilies}
                searchable
                clearable
                comboboxProps={{ withinPortal: true }}
              />
            </Group>
            <Stack gap={4} mt="sm">
              <Text size="11px" c="dimmed" style={{ fontFamily: "var(--mux-font-ui, inherit)" }}>
                UI: {SAMPLE_TEXT}
              </Text>
              <Text size="13px" style={{ fontFamily: "var(--mux-font-doc, inherit)" }}>
                Doc: {SAMPLE_TEXT}
              </Text>
            </Stack>
          </Card>

          <Card className="glass-card" withBorder radius="md" padding="sm">
            <Tabs value={tab} onChange={(value) => setTab(value ?? "google")} variant="pills">
              <Tabs.List mb="xs">
                {fontSources.map((item) => (
                  <Tabs.Tab key={item.id} value={item.id} leftSection={<IconTypography size={12} />}>
                    {item.title}
                  </Tabs.Tab>
                ))}
              </Tabs.List>

              <TextInput
                size="xs"
                leftSection={<IconSearch size={13} />}
                placeholder={tab === "google" ? "Search Google Fonts, e.g. Inter, JetBrains Mono…" : "Filter system fonts…"}
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                rightSection={searching ? <Loader size={12} /> : null}
              />

              {searchError && (
                <Text size="xs" c="red" mt="xs">
                  {searchError}
                </Text>
              )}

              <Stack gap={4} mt="xs">
                {results.map((family) => (
                  <Group key={family.family} gap={8} wrap="nowrap" className="plugin-chip">
                    <Text size="xs" fw={600} truncate style={{ flex: 1 }}>
                      {family.family}
                    </Text>
                    <Badge size="xs" variant="light" color="gray" style={{ textTransform: "none" }}>
                      {family.category}
                    </Badge>
                    <Badge size="xs" variant="light" color="gray">
                      {family.variants.length} faces
                    </Badge>
                    <Button
                      size="compact-xs"
                      variant="light"
                      leftSection={source.downloadable ? <IconDownload size={12} /> : <IconTypography size={12} />}
                      onClick={() =>
                        source.downloadable
                          ? void openPicker(family)
                          : installSystem(family.family, "ui")
                      }
                    >
                      {source.downloadable ? "Install" : "Use as UI"}
                    </Button>
                  </Group>
                ))}
                {!searching && results.length === 0 && !searchError && (
                  <Text size="xs" c="dimmed">
                    {tab === "google"
                      ? "Loading catalog… type to search 1,900+ families."
                      : "No system fonts match."}
                  </Text>
                )}
              </Stack>
            </Tabs>
          </Card>

          <Card className="glass-card" withBorder radius="md" padding="sm">
            <Text size="xs" tt="uppercase" fw={700} c="dimmed" mb="xs">
              Installed ({config.installed.length})
            </Text>
            {config.installed.length === 0 && (
              <Text size="xs" c="dimmed">
                No custom fonts installed yet. Search Google Fonts above and click Install.
              </Text>
            )}
            <Stack gap={4}>
              {config.installed.map((font) => (
                <Group key={font.family} gap={8} wrap="nowrap" className="plugin-chip">
                  <Text size="xs" fw={600} truncate style={{ flex: 1 }}>
                    {font.family}
                    {font.system && <Badge size="xs" variant="light" color="gray" ml={6}>system</Badge>}
                  </Text>
                  {!font.system && (
                    <Text size="10px" c="dimmed" truncate style={{ maxWidth: 160 }}>
                      {font.variants.map(variantLabel).join(", ")}
                    </Text>
                  )}
                  <Tooltip label="Remove font" withArrow>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => remove(font.family)}
                      aria-label={`Remove ${font.family}`}
                    >
                      <IconTrash size={13} />
                    </button>
                  </Tooltip>
                </Group>
              ))}
            </Stack>
          </Card>

          {error && (
            <Text size="xs" c="red">
              {error}
            </Text>
          )}
        </Stack>
      </ScrollArea>

      <Modal
        opened={Boolean(picker)}
        onClose={() => setPicker(null)}
        title={picker ? `Install ${picker.family.family}` : "Install font"}
        centered
        size="sm"
      >
        {picker && (
          <Stack gap="xs">
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {picker.family.category} · {picker.variants.length} faces available
              </Text>
              {busy && <Loader size={14} />}
            </Group>
            {picker.variants.length === 0 && (
              <Text size="xs" c="dimmed">
                No downloadable faces found for this family.
              </Text>
            )}
            {picker.variants.map((variant) => (
              <Checkbox
                key={variantKey(variant)}
                size="xs"
                label={
                  <Text size="xs" style={{ fontFamily: `"${picker.family.family}", sans-serif`, fontWeight: variant.weight === "700" ? 700 : 400, fontStyle: variant.style }}>
                    {variantLabel(variant)}
                  </Text>
                }
                checked={selected.has(variantKey(variant))}
                onChange={() => toggleVariant(variantKey(variant))}
              />
            ))}
            <Group justify="flex-end" mt="xs">
              <Button size="xs" variant="subtle" leftSection={<IconX size={13} />} onClick={() => setPicker(null)}>
                Cancel
              </Button>
              <Button
                size="xs"
                loading={busy}
                leftSection={<IconDownload size={13} />}
                disabled={selected.size === 0 || picker.variants.length === 0}
                onClick={() => void confirmInstall()}
              >
                Download & use
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
