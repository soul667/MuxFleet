// Site panel: read-only per-workspace blog view with reader annotations.
//
// The panel renders pages served by the local site server and lets the user
// draw lines (划线) and add margin comments (批注) on stable source lines.
// Annotations are stored by the site server in .annotations.json — the
// Markdown tree is never touched from this panel.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconBook2,
  IconExternalLink,
  IconHighlight,
  IconNotes,
  IconRefresh,
  IconSend,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import {
  SITE_URL,
  siteClient,
  type SiteAnnotation,
  type SitePage,
  type SitePageSummary,
} from "./client";

const ANNOTATION_CSS = `
.site-panel { height: 100%; }
.site-panel .site-header { flex-shrink: 0; border-bottom: 1px solid var(--mantine-color-dark-4); padding: 6px 10px; }
.site-panel .site-body { flex: 1; min-height: 0; display: flex; }
.site-panel .site-nav { width: 208px; flex-shrink: 0; border-right: 1px solid var(--mantine-color-dark-4); padding: 8px; overflow: auto; }
.site-panel .site-nav-item { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 6px 8px; border-radius: 6px; cursor: pointer; font-size: 12px; color: var(--mantine-color-gray-3); }
.site-panel .site-nav-item:hover { background: var(--mantine-color-dark-5); color: #fff; }
.site-panel .site-nav-item.active { background: var(--mantine-color-dark-4); color: #dbe7ff; }
.site-panel .site-nav-date { display: block; font-size: 10px; color: var(--mantine-color-dark-2); margin-top: 2px; }
.site-panel .site-reader { flex: 1; min-width: 0; overflow: auto; padding: 22px 30px 60px; }
.site-panel .site-content { max-width: 740px; margin: 0 auto; color: var(--mantine-color-gray-1); font-size: 14px; line-height: 1.85; }
.site-panel .site-content h1 { font-size: 24px; margin: 0 0 10px; }
.site-panel .site-content h2 { font-size: 19px; margin: 26px 0 8px; padding-bottom: 5px; border-bottom: 1px solid var(--mantine-color-dark-4); }
.site-panel .site-content h3 { font-size: 16px; margin: 20px 0 6px; }
.site-panel .site-content p { margin: 9px 0; }
.site-panel .site-content a { color: #7ab4ff; }
.site-panel .site-content img { max-width: 100%; border-radius: 8px; }
.site-panel .site-content code { background: var(--mantine-color-dark-5); padding: 2px 6px; border-radius: 4px; font-size: 12px; }
.site-panel .site-content pre { background: var(--mantine-color-dark-6); border: 1px solid var(--mantine-color-dark-4); padding: 12px; border-radius: 8px; overflow: auto; }
.site-panel .site-content pre code { background: none; padding: 0; }
.site-panel .site-content blockquote { margin: 10px 0; padding: 2px 14px; border-left: 3px solid #3d6ea8; color: var(--mantine-color-gray-5); }
.site-panel .site-content hr { border: none; border-top: 1px solid var(--mantine-color-dark-4); margin: 20px 0; }
.site-panel .site-content li { margin: 3px 0; }
.site-panel .site-content [data-line] { border-radius: 3px; transition: background 0.12s; }
.site-panel .site-content [data-line]:hover { background: rgba(255, 255, 255, 0.06); }
.site-panel .site-content [data-line].annot-line { background: rgba(255, 212, 90, 0.14); text-decoration: underline; text-decoration-color: #ffd45a; text-underline-offset: 3px; }
.site-panel .site-content [data-line].note-line { background: rgba(122, 180, 255, 0.1); }
.site-panel .site-mark { margin-left: 6px; font-size: 10px; font-weight: 700; color: #ffd45a; }
.site-panel .site-mark.note { color: #7ab4ff; cursor: pointer; }
.site-panel .site-meta { color: var(--mantine-color-dark-2); font-size: 12px; margin-bottom: 18px; }
.site-panel .site-tag { margin-right: 5px; }
.site-panel .site-float { position: fixed; z-index: 400; display: flex; gap: 4px; align-items: center; background: var(--mantine-color-dark-6); border: 1px solid var(--mantine-color-dark-4); border-radius: 8px; padding: 4px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35); }
.site-panel .site-notes { width: 240px; flex-shrink: 0; border-left: 1px solid var(--mantine-color-dark-4); padding: 8px; overflow: auto; }
.site-panel .site-note-item { cursor: pointer; }
.site-panel .site-note-item:hover { background: var(--mantine-color-dark-5); }
.site-panel .site-note-flash { animation: site-flash 1.2s ease; }
@keyframes site-flash { 0%, 100% { background: transparent; } 30% { background: rgba(255, 212, 90, 0.3); } }
.site-panel .site-empty { margin: 12px; }
`;

const LINE_ANNOTATION = "line";
const NOTE_ANNOTATION = "note";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `a${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function formatTimestamp(value: number | null | undefined): string {
  if (!value) return "never";
  return new Date(value * 1000).toLocaleString();
}

/** Insert underline markers and note markers into the rendered page. */
function applyAnnotations(
  container: HTMLElement | null,
  page: SitePage | null,
  annotations: SiteAnnotation[],
): void {
  if (!container || !page) return;
  for (const mark of container.querySelectorAll<HTMLElement>("sup.site-mark")) mark.remove();
  for (const el of container.querySelectorAll<HTMLElement>("[data-line]")) {
    el.classList.remove("annot-line", "note-line");
  }
  const pageAnns = annotations.filter((item) => item.page === page.path);
  const lineIndex = new Map<number, number>();
  const noteIndex = new Map<number, number>();
  pageAnns.forEach((item, index) => {
    if (item.kind === LINE_ANNOTATION) lineIndex.set(item.line, index + 1);
    else noteIndex.set(item.line, index + 1);
  });
  for (const el of container.querySelectorAll<HTMLElement>("[data-line]")) {
    const line = Number(el.dataset.line ?? "");
    if (!line) continue;
    const sup = document.createElement("sup");
    sup.className = "site-mark";
    if (lineIndex.has(line)) {
      el.classList.add("annot-line");
      sup.textContent = String(lineIndex.get(line));
      sup.dataset.annot = LINE_ANNOTATION;
      el.appendChild(sup);
    }
    if (noteIndex.has(line)) {
      el.classList.add("note-line");
      const mark = document.createElement("sup");
      mark.className = "site-mark note";
      mark.textContent = String(noteIndex.get(line));
      mark.dataset.annot = NOTE_ANNOTATION;
      mark.dataset.line = String(line);
      el.appendChild(mark);
    }
  }
}

interface HoverInfo {
  line: number;
  rect: DOMRect;
  text: string;
}

interface NoteDraft {
  line: number;
  rect: DOMRect;
  text: string;
  note: string;
}

export function SitePanel({ workspaceName }: { workspaceName: string }) {
  const [serverUp, setServerUp] = useState<boolean | null>(null);
  const [pages, setPages] = useState<SitePageSummary[]>([]);
  const [publishedAt, setPublishedAt] = useState<number | null>(null);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [page, setPage] = useState<SitePage | null>(null);
  const [annotations, setAnnotations] = useState<SiteAnnotation[]>([]);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [notesOpen, setNotesOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const readerRef = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const saving = useRef(false);

  const refreshPages = useCallback(async () => {
    try {
      const data = await siteClient.listPages(workspaceName);
      setPages(data.pages.filter((item) => !item.draft));
      setPublishedAt(data.published_at);
      return data;
    } catch (err) {
      setError(`无法获取页面列表: ${String(err)}`);
      return null;
    }
  }, [workspaceName]);

  const loadPage = useCallback(
    async (path: string) => {
      setError(null);
      try {
        const [next, anns] = await Promise.all([
          siteClient.getPage(workspaceName, path),
          siteClient.getAnnotations(workspaceName, path),
        ]);
        setPage(next);
        setCurrentPath(path);
        setAnnotations(anns.annotations);
      } catch (err) {
        setError(`无法加载页面 ${path}: ${String(err)}`);
      }
    },
    [workspaceName],
  );

  const reload = useCallback(() => {
    void refreshPages().then((data) => {
      const path = currentPath ?? data?.pages.find((item) => item.path === "index.md")?.path ?? data?.pages[0]?.path;
      if (path) void loadPage(path);
    });
  }, [refreshPages, loadPage, currentPath]);

  // Health + initial load on workspace change.
  useEffect(() => {
    let cancelled = false;
    setServerUp(null);
    setPages([]);
    setPage(null);
    setAnnotations([]);
    setCurrentPath(null);
    void siteClient.health().then((up) => {
      if (cancelled) return;
      setServerUp(up);
      if (!up) return;
      void refreshPages().then((data) => {
        const path = data?.pages.find((item) => item.path === "index.md")?.path ?? data?.pages[0]?.path;
        if (path) void loadPage(path);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceName, refreshPages, loadPage]);

  // Re-apply annotation marks whenever the page or annotations change.
  useEffect(() => {
    applyAnnotations(readerRef.current, page, annotations);
  }, [page, annotations]);

  // Scroll to top on page switch.
  useEffect(() => {
    readerRef.current?.scrollTo({ top: 0 });
  }, [currentPath]);

  const visibleAnnotations = useMemo(
    () => annotations.filter((item) => item.page === page?.path).sort((a, b) => a.line - b.line),
    [annotations, page],
  );

  const lineHas = (line: number, kind: string) =>
    visibleAnnotations.some((item) => item.line === line && item.kind === kind);

  const persistAnnotations = useCallback(
    async (next: SiteAnnotation[]) => {
      if (!page || saving.current) return;
      saving.current = true;
      const previous = annotations;
      setAnnotations(next);
      try {
        const saved = await siteClient.saveAnnotations(workspaceName, page.path, next);
        setAnnotations(saved.annotations);
      } catch (err) {
        setAnnotations(previous);
        setError(`保存批注失败: ${String(err)}`);
      } finally {
        saving.current = false;
      }
    },
    [page, annotations, workspaceName],
  );

  const toggleLine = (line: number, text: string) => {
    if (lineHas(line, LINE_ANNOTATION)) {
      void persistAnnotations(
        visibleAnnotations.filter((item) => !(item.line === line && item.kind === LINE_ANNOTATION)),
      );
      return;
    }
    const item: SiteAnnotation = {
      id: newId(),
      page: page?.path ?? "",
      line,
      kind: LINE_ANNOTATION,
      text: text.slice(0, 200),
      created_at: Math.floor(Date.now() / 1000),
    };
    void persistAnnotations([...visibleAnnotations, item]);
  };

  const saveNote = () => {
    if (!draft) return;
    const item: SiteAnnotation = {
      id: newId(),
      page: page?.path ?? "",
      line: draft.line,
      kind: NOTE_ANNOTATION,
      text: draft.text.slice(0, 200),
      note: draft.note.trim().slice(0, 1000),
      created_at: Math.floor(Date.now() / 1000),
    };
    setDraft(null);
    void persistAnnotations([...visibleAnnotations, item]);
  };

  const deleteAnnotation = (id: string) => {
    void persistAnnotations(visibleAnnotations.filter((item) => item.id !== id));
  };

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await siteClient.publish(workspaceName);
      setPublishedAt(result.published_at);
      await refreshPages();
      setCurrentPath((path) => path ?? "index.md");
    } catch (err) {
      setError(`发布失败: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const jumpToLine = (line: number, annotId: string) => {
    const el = readerRef.current?.querySelector<HTMLElement>(`[data-line="${line}"]`);
    el?.scrollIntoView({ block: "center" });
    setFlash(annotId);
    window.setTimeout(() => setFlash(null), 1200);
  };

  const openInBrowser = () => {
    const path = currentPath ?? "index.md";
    window.open(`${SITE_URL}/workspaces/${encodeURIComponent(workspaceName)}/site/?path=${encodeURIComponent(path)}`, "_blank", "noopener");
  };

  // Hover handling: delay hiding so the floating toolbar stays clickable.
  const scheduleHide = useCallback(() => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setHover(null), 180);
  }, []);
  const cancelHide = useCallback(() => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);

  const onReaderMouseOver = (event: React.MouseEvent<HTMLDivElement>) => {
    if (draft) return;
    const el = (event.target as HTMLElement).closest<HTMLElement>("[data-line]");
    if (!el) {
      setHover(null);
      return;
    }
    const line = Number(el.dataset.line ?? "");
    if (!line) return;
    cancelHide();
    setHover({ line, rect: el.getBoundingClientRect(), text: (el.textContent ?? "").trim() });
  };

  const openNoteDraft = () => {
    if (!hover) return;
    const selection = window.getSelection()?.toString().trim() ?? "";
    setHover(null);
    setDraft({ line: hover.line, rect: hover.rect, text: hover.text, note: selection });
  };

  const onReaderClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.classList.contains("site-mark") && target.dataset.annot === NOTE_ANNOTATION) {
      setNotesOpen(true);
      const line = Number(target.dataset.line ?? 0);
      const annot = visibleAnnotations.find((item) => item.line === line && item.kind === NOTE_ANNOTATION);
      if (annot) jumpToLine(line, annot.id);
    }
  };

  return (
    <Stack gap={0} className="site-panel" style={{ height: "100%" }}>
      <style>{ANNOTATION_CSS}</style>

      <Group className="site-header" justify="space-between" wrap="nowrap">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconBook2 size={15} />
          <Text size="sm" fw={600} style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
            {workspaceName} · Site
          </Text>
          {serverUp === null && <Badge size="xs" variant="light" color="gray">checking…</Badge>}
          {serverUp === true && (
            <Badge size="xs" variant="light" color="green">online</Badge>
          )}
          {serverUp === false && (
            <Badge size="xs" variant="light" color="red">site server offline</Badge>
          )}
        </Group>
        <Group gap={6} wrap="nowrap">
          <Tooltip label="Open in browser" withArrow>
            <ActionIcon size="sm" variant="subtle" onClick={openInBrowser} disabled={!serverUp}>
              <IconExternalLink size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Reader notes" withArrow>
            <ActionIcon
              size="sm"
              variant={notesOpen ? "light" : "subtle"}
              onClick={() => setNotesOpen((open) => !open)}
              disabled={!serverUp}
            >
              <IconNotes size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Refresh" withArrow>
            <ActionIcon size="sm" variant="subtle" onClick={reload} disabled={!serverUp}>
              <IconRefresh size={14} />
            </ActionIcon>
          </Tooltip>
          <Button size="xs" variant="light" onClick={() => void publish()} loading={busy} disabled={!serverUp}>
            Publish
          </Button>
        </Group>
      </Group>

      {error && (
        <Group gap={6} px="sm" py={4} style={{ background: "rgba(200, 80, 60, 0.12)" }}>
          <IconAlertCircle size={13} color="#e36b5a" />
          <Text size="xs" c="#e36b5a">{error}</Text>
          <ActionIcon size="xs" variant="subtle" onClick={() => setError(null)}>
            <IconX size={12} />
          </ActionIcon>
        </Group>
      )}

      <div className="site-body">
        <ScrollArea className="site-nav">
          {pages.map((item) => (
            <button
              key={item.path}
              type="button"
              className={`site-nav-item${item.path === currentPath ? " active" : ""}`}
              onClick={() => void loadPage(item.path)}
              title={item.path}
            >
              {item.title}
              <span className="site-nav-date">
                {item.date || new Date(item.updated_at * 1000).toLocaleDateString()}
              </span>
            </button>
          ))}
        </ScrollArea>

        {serverUp === false ? (
          <Paper className="site-empty" withBorder p="lg" radius="md">
            <Stack gap="xs">
              <Text size="sm" fw={600}>Site server is offline</Text>
              <Text size="xs" c="dimmed">
                Start the local site service to read and annotate this workspace's blog:
              </Text>
              <Text size="xs" style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>
                bash deploy/site-server/start.sh
              </Text>
            </Stack>
          </Paper>
        ) : pages.length === 0 && serverUp === true ? (
          <Paper className="site-empty" withBorder p="lg" radius="md">
            <Stack gap="xs">
              <Text size="sm" fw={600}>这个工作区还没有站点内容</Text>
              <Text size="xs" c="dimmed">
                站点由 AI 维护：让 Agent 通过 Site 技能 / MCP 工具（site_write_page、
                site_publish）创建工作记录页面，或者先点 Publish 生成首页。
              </Text>
              <Button size="xs" variant="light" w={120} onClick={() => void publish()} loading={busy}>
                初始化站点
              </Button>
            </Stack>
          </Paper>
        ) : (
          <div
            ref={readerRef}
            className="site-reader"
            onMouseOver={onReaderMouseOver}
            onMouseLeave={scheduleHide}
            onScroll={() => setHover(null)}
            onClick={onReaderClick}
          >
            {page && (
              <div className="site-content">
                <h1>{page.title}</h1>
                <div className="site-meta">
                  {(page.meta.date as string | undefined) ?? ""}
                  {(page.meta.tags as string[] | undefined)?.map((tag) => (
                    <Badge key={tag} className="site-tag" size="xs" variant="light" color="blue">
                      {tag}
                    </Badge>
                  ))}
                </div>
                <div dangerouslySetInnerHTML={{ __html: page.html }} />
              </div>
            )}
          </div>
        )}

        {notesOpen && (
          <ScrollArea className="site-notes">
            <Group justify="space-between" px={2} mb={6}>
              <Text size="xs" fw={600} c="dimmed">
                {visibleAnnotations.length} annotations
              </Text>
              <Text size="xs" c="dimmed">
                发布于 {formatTimestamp(publishedAt)}
              </Text>
            </Group>
            {visibleAnnotations.length === 0 && (
              <Text size="xs" c="dimmed">
                把鼠标移到某一行上可以划线或添加批注。
              </Text>
            )}
            {visibleAnnotations.map((item) => (
              <Paper
                key={item.id}
                withBorder
                p="xs"
                radius="sm"
                mb={6}
                className={`site-note-item${flash === item.id ? " site-note-flash" : ""}`}
                onClick={() => jumpToLine(item.line, item.id)}
              >
                <Group gap={6} justify="space-between" wrap="nowrap">
                  <Group gap={6} wrap="nowrap">
                    <Badge size="xs" variant="light" color={item.kind === LINE_ANNOTATION ? "yellow" : "blue"}>
                      §{item.line}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {item.kind === LINE_ANNOTATION ? "划线" : "批注"}
                    </Text>
                  </Group>
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    onClick={(event) => {
                      event.stopPropagation();
                      deleteAnnotation(item.id);
                    }}
                    aria-label="Delete annotation"
                  >
                    <IconTrash size={12} />
                  </ActionIcon>
                </Group>
                <Text size="xs" c="dimmed" lineClamp={2}>
                  {item.note || item.text}
                </Text>
              </Paper>
            ))}
          </ScrollArea>
        )}
      </div>

      {hover && !draft && (
        <div
          className="site-float"
          style={{ top: Math.max(8, hover.rect.top - 34), left: hover.rect.left }}
          onMouseEnter={cancelHide}
          onMouseLeave={scheduleHide}
        >
          <Tooltip label={lineHas(hover.line, LINE_ANNOTATION) ? "取消划线" : "划线"} withArrow>
            <ActionIcon
              size="sm"
              variant={lineHas(hover.line, LINE_ANNOTATION) ? "filled" : "subtle"}
              color="yellow"
              onClick={() => toggleLine(hover.line, hover.text)}
            >
              <IconHighlight size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="批注" withArrow>
            <ActionIcon size="sm" variant="subtle" color="blue" onClick={openNoteDraft}>
              <IconNotes size={14} />
            </ActionIcon>
          </Tooltip>
        </div>
      )}

      {draft && (
        <Paper
          className="site-float"
          withBorder
          p="sm"
          radius="md"
          style={{
            top: Math.min(draft.rect.bottom + 8, window.innerHeight - 170),
            left: draft.rect.left,
            width: 320,
            flexDirection: "column",
            alignItems: "stretch",
          }}
        >
          <Group justify="space-between" mb={4}>
            <Text size="xs" fw={600}>批注 · 第 {draft.line} 行</Text>
            <ActionIcon size="xs" variant="subtle" onClick={() => setDraft(null)} aria-label="Close">
              <IconX size={12} />
            </ActionIcon>
          </Group>
          {draft.text && (
            <Text size="xs" c="dimmed" lineClamp={2} mb={4}>
              “{draft.text.slice(0, 80)}”
            </Text>
          )}
          <Textarea
            size="xs"
            autosize
            minRows={2}
            maxRows={5}
            placeholder="写下你的想法…"
            value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.currentTarget.value })}
          />
          <Group justify="flex-end" mt={6}>
            <Button size="xs" variant="subtle" onClick={() => setDraft(null)}>
              取消
            </Button>
            <Button size="xs" variant="light" leftSection={<IconSend size={12} />} onClick={saveNote}>
              保存
            </Button>
          </Group>
        </Paper>
      )}
    </Stack>
  );
}
