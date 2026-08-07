// Sample extension: Snippets — a panel with copy-to-clipboard code snippets
// plus a Skill for agents. Demonstrates the Panel + Skill contribution
// points and extension-local data.

import { useState } from "react";
import { Badge, Card, CopyButton, Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconCode, IconCopy, IconCheck } from "@tabler/icons-react";
import type { ExtensionContext, SkillDefinition } from "../../types";

export const snippetsManifest = {
  id: "samples.snippets",
  name: "Code Snippets",
  version: "0.1.0",
  description: "Example extension: common code snippets panel and agent skill.",
  contributes: {
    panels: [{ id: "snippets", title: "Snippets" }],
    skills: [
      {
        id: "insert-bash-snippet",
        title: "Insert a bash snippet",
        description: "Insert a common bash snippet into the current note.",
      },
    ],
  },
};

interface Snippet {
  id: string;
  title: string;
  language: string;
  code: string;
}

const SNIPPETS: Snippet[] = [
  {
    id: "bash-venv",
    title: "Activate venv",
    language: "bash",
    code: "source .venv/bin/activate",
  },
  {
    id: "bash-watch",
    title: "Watch GPU",
    language: "bash",
    code: "nvidia-smi --query-gpu=index,name,utilization.gpu,memory.used --format=csv -l 5",
  },
  {
    id: "python-json",
    title: "Pretty-print JSON",
    language: "python",
    code: "import json\n\ndata = json.load(open('out.json'))\nprint(json.dumps(data, indent=2))",
  },
  {
    id: "python-progress",
    title: "Progress loop",
    language: "python",
    code: "from tqdm import tqdm\n\nfor item in tqdm(items):\n    ...",
  },
];

function SnippetsPanel() {
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <Stack gap={6} p="xs">
      <Text size="xs" c="dimmed">
        Click a snippet to copy it.
      </Text>
      {SNIPPETS.map((snippet) => (
        <Card key={snippet.id} withBorder radius="md" padding="sm">
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Group gap={6} style={{ minWidth: 0 }}>
              <IconCode size={13} />
              <Text size="xs" fw={600} truncate>
                {snippet.title}
              </Text>
              <Badge size="xs" variant="light">
                {snippet.language}
              </Badge>
            </Group>
            <CopyButton value={snippet.code} timeout={1200}>
              {({ copied: isCopied, copy }) => (
                <Tooltip label={isCopied ? "Copied" : "Copy"} withArrow>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      copy();
                      setCopied(snippet.id);
                    }}
                    aria-label={`Copy ${snippet.title}`}
                  >
                    {isCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                  </button>
                </Tooltip>
              )}
            </CopyButton>
          </Group>
          <Text size="10px" c="dimmed" ff="monospace" mt={4} style={{ whiteSpace: "pre-wrap" }} lineClamp={2}>
            {snippet.code}
          </Text>
        </Card>
      ))}
      {copied && <Text size="10px" c="teal">{`Copied ${copied}`}</Text>}
    </Stack>
  );
}

const BASH_SNIPPET_SKILL: SkillDefinition = {
  id: "insert-bash-snippet",
  title: "Insert a bash snippet",
  description: "Insert a common bash snippet into the current note.",
  body: `When asked for a common bash snippet, prefer one of the built-in snippets
(source .venv/bin/activate, GPU watch loop, JSON pretty-print). Insert it as a
fenced code block with the bash language tag. Keep the snippet minimal.`,
};

export function activateSnippets(context: ExtensionContext): void {
  context.panels.register({ id: "snippets", title: "Snippets", component: SnippetsPanel });
  context.skills.register(BASH_SNIPPET_SKILL);
}
