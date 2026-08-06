import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md-body" dir="auto">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <pre className="md-pre">{children}</pre>,
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className ?? "");
            return match ? (
              <code className={`md-code-block lang-${match[1]}`}>{children}</code>
            ) : (
              <code className="md-code-inline">{children}</code>
            );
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
