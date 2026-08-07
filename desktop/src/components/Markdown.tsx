// Markdown renderer shared by chat, docs preview and any embedded note.
// Code blocks follow the wolai.com style (header bar + language tag) with
// highlight.js syntax highlighting and double-click-to-copy.

import { useMemo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import python from "highlight.js/lib/languages/python";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";
import yaml from "highlight.js/lib/languages/yaml";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import sql from "highlight.js/lib/languages/sql";
import rust from "highlight.js/lib/languages/rust";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import markdownLang from "highlight.js/lib/languages/markdown";
import shell from "highlight.js/lib/languages/shell";
import "highlight.js/styles/github-dark.css";
import "katex/dist/katex.min.css";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
} from "@tabler/icons-react";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("shell", shell);
hljs.registerLanguage("python", python);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("html", xml);
hljs.registerLanguage("css", css);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("go", go);
hljs.registerLanguage("java", java);
hljs.registerLanguage("cpp", cpp);
hljs.registerLanguage("csharp", csharp);
hljs.registerLanguage("markdown", markdownLang);

const LANG_ALIASES: Record<string, string> = {
  sh: "bash",
  py: "python",
  js: "javascript",
  ts: "typescript",
  jsx: "javascript",
  tsx: "typescript",
  md: "markdown",
  h: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  cs: "csharp",
};

function highlight(code: string, language: string): string {
  const lang = LANG_ALIASES[language] ?? language;
  if (hljs.getLanguage(lang)) {
    try {
      return hljs.highlight(code, { language: lang }).value;
    } catch {
      // fall through to auto-detect
    }
  }
  try {
    return hljs.highlightAuto(code).value;
  } catch {
    return code;
  }
}

function CodeBlock({ language, children }: { language: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => String(children ?? "").replace(/\n$/, ""), [children]);
  const html = useMemo(() => highlight(code, language), [code, language]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className={`wl-code${collapsed ? " wl-code-collapsed" : ""}`} data-language={language}>
      <div className="wl-code-bar">
        <button
          type="button"
          className="wl-code-toggle"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand code" : "Collapse code"}
        >
          {collapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
        </button>
        <span className="wl-code-lang">{language}</span>
        <button
          type="button"
          className="wl-code-copy"
          onClick={() => void copy()}
          aria-label="Copy code"
          title="Copy"
        >
          {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
        </button>
      </div>
      {!collapsed && (
        <pre
          className="wl-code-pre"
          onDoubleClick={() => void copy()}
          title="Double-click to copy"
        >
          <code
            className="hljs wl-code-body"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </pre>
      )}
    </div>
  );
}

/** Collapsible fold block: first code line is the title, the rest is body
    markdown. Rendered from ```` ```muxfleet-fold ```` fenced blocks. */
function FoldBlock({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const raw = String(children ?? "").replace(/\n$/, "");
  const firstLine = raw.split("\n")[0] ?? "";
  const body = raw.split("\n").slice(1).join("\n").trim();
  const title = firstLine.trim() || "折叠块";

  return (
    <div className="wl-fold">
      <button
        type="button"
        className="wl-fold-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="wl-fold-arrow">
          {open ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
        </span>
        <span className="wl-fold-title">{title}</span>
      </button>
      {open && body && (
        <div className="wl-fold-body">
          <Markdown text={body} />
        </div>
      )}
    </div>
  );
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md-body" dir="auto">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const match = /language-([\w-]+)/.exec(className ?? "");
            if (match) {
              if (match[1] === "muxfleet-fold") {
                return <FoldBlock>{children}</FoldBlock>;
              }
              return <CodeBlock language={match[1]}>{children}</CodeBlock>;
            }
            return <code className="md-code-inline">{children}</code>;
          },
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="md-table-wrap">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
