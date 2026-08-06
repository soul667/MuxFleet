import { useEffect, useRef } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Markdown as MarkdownExtension } from "tiptap-markdown";
import { ActionIcon, Badge, Group, Text, Tooltip } from "@mantine/core";
import {
  IconBold,
  IconItalic,
  IconStrikethrough,
  IconCode,
  IconList,
  IconListNumbers,
  IconQuote,
  IconH1,
  IconH2,
  IconH3,
  IconLink,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconDeviceFloppy,
} from "@tabler/icons-react";

function ToolbarButton({
  onClick,
  active,
  label,
  children,
  disabled,
}: {
  onClick: () => void;
  active?: boolean;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Tooltip label={label} withArrow>
      <ActionIcon
        size="sm"
        variant={active ? "light" : "subtle"}
        color={active ? "gray" : "gray"}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
      >
        {children}
      </ActionIcon>
    </Tooltip>
  );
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
  const initialRef = useRef(content);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  function markdownOf(editor: Editor): string {
  return (editor.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown();
}

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: { languageClassPrefix: "lang-" },
      }),
      Link.configure({ openOnClick: false, autolink: true }),
      MarkdownExtension.configure({ html: false, tightLists: true }),
    ],
    content: initialRef.current,
    onUpdate: ({ editor }) => {
      const markdown = markdownOf(editor);
      if (markdown !== initialRef.current) onContentChange(markdown);
    },
    editorProps: {
      attributes: {
        class: "doc-editor-content",
      },
    },
  });

  // External content change (document switched) while the editor is clean:
  // reset the document without losing user edits.
  useEffect(() => {
    if (!editor) return;
    if (dirtyRef.current) return;
    const current = markdownOf(editor);
    if (current !== content) {
      initialRef.current = content;
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [content, editor]);

  if (!editor) return null;

  return (
    <div className="doc-editor">
      <Group className="doc-toolbar" gap={2} wrap="wrap">
        <ToolbarButton label="Undo" onClick={() => editor.chain().focus().undo().run()}>
          <IconArrowBackUp size={14} />
        </ToolbarButton>
        <ToolbarButton label="Redo" onClick={() => editor.chain().focus().redo().run()}>
          <IconArrowForwardUp size={14} />
        </ToolbarButton>
        <span className="doc-toolbar-sep" />
        <ToolbarButton
          label="Heading 1"
          active={editor.isActive("heading", { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <IconH1 size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 2"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <IconH2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 3"
          active={editor.isActive("heading", { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <IconH3 size={14} />
        </ToolbarButton>
        <span className="doc-toolbar-sep" />
        <ToolbarButton
          label="Bold"
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <IconBold size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <IconItalic size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          active={editor.isActive("strike")}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <IconStrikethrough size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Inline code"
          active={editor.isActive("code")}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <IconCode size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Code block"
          active={editor.isActive("codeBlock")}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <IconCode size={14} />
        </ToolbarButton>
        <span className="doc-toolbar-sep" />
        <ToolbarButton
          label="Bullet list"
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <IconList size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Ordered list"
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <IconListNumbers size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Blockquote"
          active={editor.isActive("blockquote")}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <IconQuote size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Add link"
          active={editor.isActive("link")}
          onClick={() => {
            const previous = editor.getAttributes("link").href as string | undefined;
            const url = window.prompt("Link URL", previous ?? "https://");
            if (url === null) return;
            if (url === "") {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
            } else {
              editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
            }
          }}
        >
          <IconLink size={14} />
        </ToolbarButton>
        <span style={{ flex: 1 }} />
        {dirty && (
          <Badge size="xs" variant="light">
            unsaved
          </Badge>
        )}
        <Tooltip label="Save document" withArrow>
          <ActionIcon
            size="sm"
            variant={dirty ? "light" : "subtle"}
            loading={saving}
            onClick={onSave}
            aria-label="Save document"
          >
            <IconDeviceFloppy size={14} />
          </ActionIcon>
        </Tooltip>
      </Group>
      <EditorContent editor={editor} className="doc-editor-canvas" />
      <Text size="xs" c="dimmed" mt={4}>
        Markdown is saved on disk; it stays in sync with the server.
      </Text>
    </div>
  );
}
