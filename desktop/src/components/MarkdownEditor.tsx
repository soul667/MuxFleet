import { useEffect, useRef } from "react";
import { Crepe } from "@milkdown/crepe";
import { Badge, Group, Tooltip } from "@mantine/core";
import { IconDeviceFloppy } from "@tabler/icons-react";
import "@milkdown/crepe/theme/frame.css";
import "@milkdown/crepe/theme/frame-dark.css";

function CrepeEditor({
  content,
  onContentChange,
}: {
  content: string;
  onContentChange: (markdown: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef(content);
  const lastEmittedRef = useRef<string | null>(null);
  contentRef.current = content;

  useEffect(() => {
    if (!rootRef.current) return;
    const crepe = new Crepe({
      root: rootRef.current,
      defaultValue: contentRef.current,
      features: {
        [Crepe.Feature.Toolbar]: true,
        [Crepe.Feature.TopBar]: false,
        [Crepe.Feature.BlockEdit]: true,
        [Crepe.Feature.LinkTooltip]: true,
        [Crepe.Feature.Table]: true,
        [Crepe.Feature.Latex]: true,
        [Crepe.Feature.CodeMirror]: false,
        [Crepe.Feature.AI]: false,
        [Crepe.Feature.Placeholder]: true,
      },
      featureConfigs: {
        [Crepe.Feature.Placeholder]: {
          text: "Write something… use [[ for wiki links, # for tags",
        },
      },
    });
    crepe.on((listener) => {
      listener.markdownUpdated((_ctx, markdown) => {
        if (lastEmittedRef.current === markdown) return;
        lastEmittedRef.current = markdown;
        onContentChange(markdown);
      });
    });
    void crepe.create();
    return () => {
      void crepe.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={rootRef} className="crepe-root" />;
}

export function MarkdownEditor({
  content,
  dirty,
  saving,
  onContentChange,
  onSave,
}: {
  content: string;
  dirty: boolean;
  saving: boolean;
  onContentChange: (markdown: string) => void;
  onSave: () => void;
}) {
  return (
    <div className="doc-editor">
      <CrepeEditor content={content} onContentChange={onContentChange} />
      <Group justify="flex-end" gap={6} mt={6}>
        {dirty && (
          <Badge size="xs" variant="light">
            unsaved
          </Badge>
        )}
        <Tooltip label="Save document" withArrow>
          <button
            type="button"
            className="icon-btn"
            onClick={onSave}
            aria-label="Save document"
            disabled={saving || !dirty}
          >
            <IconDeviceFloppy size={15} />
          </button>
        </Tooltip>
      </Group>
    </div>
  );
}
