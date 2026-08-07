import { useEffect, useMemo, useState } from "react";
import { Card, Group, Text } from "@mantine/core";
import { IconShare } from "@tabler/icons-react";
import { invoke } from "@tauri-apps/api/core";
import { useMuxStore, type WorkspaceDocumentSummary } from "../stores/serverStore";

interface GraphProps {
  workspace: string;
  documents: WorkspaceDocumentSummary[];
}

interface NodePos {
  id: string;
  title: string;
  x: number;
  y: number;
}

export function GraphView({ workspace, documents }: GraphProps) {
  const [edges, setEdges] = useState<[string, string][]>([]);
  const [size, setSize] = useState({ width: 560, height: 360 });
  const loadDocument = useMuxStore((s) => s.loadDocument);

  useEffect(() => {
    let cancelled = false;
    invoke<[string, string][]>("document_links", { name: workspace })
      .then((found) => {
        if (!cancelled) setEdges(found ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [workspace, documents]);

  const nodes = useMemo<NodePos[]>(() => {
    const count = documents.length;
    if (count === 0) return [];
    const width = size.width;
    const height = size.height;
    const radius = Math.min(width, height) / 2 - 46;
    const cx = width / 2;
    const cy = height / 2;
    return documents.map((document, index) => {
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      return {
        id: document.path,
        title: document.title,
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      };
    });
  }, [documents, size]);

  const edgeLines = useMemo(
    () =>
      edges
        .map(([from, to]) => {
          const a = nodes.find((node) => node.id === from);
          const b = nodes.find((node) => node.id === to);
          if (!a || !b) return null;
          return { from: a, to: b, key: `${from}->${to}` };
        })
        .filter((edge): edge is NonNullable<typeof edge> => edge !== null),
    [edges, nodes],
  );

  return (
    <Card withBorder radius="md" padding="sm">
      <Group gap={6} mb={4}>
        <IconShare size={14} />
        <Text size="sm" fw={700}>
          Graph
        </Text>
        <Text size="xs" c="dimmed">
          {documents.length} notes · {edgeLines.length} links
        </Text>
      </Group>
      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        style={{ width: "100%", height: "auto", minHeight: 260 }}
        onMouseEnter={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setSize({ width: Math.max(320, Math.round(rect.width)), height: Math.max(240, Math.round(rect.height)) });
        }}
      >
        {edgeLines.map((edge) => (
          <line
            key={edge.key}
            x1={edge.from.x}
            y1={edge.from.y}
            x2={edge.to.x}
            y2={edge.to.y}
            stroke="rgba(140, 160, 200, 0.35)"
            strokeWidth={1}
          />
        ))}
        {nodes.map((node) => (
          <g
            key={node.id}
            transform={`translate(${node.x}, ${node.y})`}
            style={{ cursor: "pointer" }}
            onClick={() => void loadDocument(node.id)}
          >
            <circle r={10} fill="rgba(90, 110, 150, 0.5)" stroke="rgba(180, 200, 235, 0.7)" strokeWidth={1.5} />
            <text
              y={-14}
              textAnchor="middle"
              fontSize={11}
              fill="rgba(220, 228, 240, 0.9)"
              style={{ userSelect: "none" }}
            >
              {node.title.length > 18 ? `${node.title.slice(0, 17)}…` : node.title}
            </text>
          </g>
        ))}
      </svg>
    </Card>
  );
}
