import { Check, Copy, GitBranch, Star } from "lucide-react";
import React, { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

import docsRaw from "./docs.md?raw";
import "./styles.css";

const GITHUB_URL = "https://github.com/ProjectBarks/bunook";
const NPM_URL = "https://www.npmjs.com/package/bunook";
const COMMAND = "npm install bunook";
const AGENT_PROMPT =
  "npm install bunook, then read the docs at https://brandonbarker.me/bunook/ before using runtime hooks.";
const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  themes: [import("shiki/dist/themes/github-light.mjs"), import("shiki/dist/themes/github-dark.mjs")],
  langs: [
    import("shiki/dist/langs/bash.mjs"),
    import("shiki/dist/langs/shell.mjs"),
    import("shiki/dist/langs/ts.mjs"),
    import("shiki/dist/langs/typescript.mjs")
  ]
});

interface CodeBlockProps {
  children: string;
  className?: string;
}

interface Feature {
  label: string;
  detail: string;
}

const features: Feature[] = [
  {
    label: "No source changes",
    detail: "works outside app code"
  },
  {
    label: "Webpack runtimes",
    detail: "supports generated fixtures"
  },
  {
    label: "Module utilities",
    detail: "no module ids required"
  }
];

const CodeBlock = ({ children, className }: CodeBlockProps) => {
  const language = className?.replace("language-", "") ?? "bash";
  const code = children.trim();
  const [html, setHtml] = useState("");

  useEffect(() => {
    let alive = true;
    highlighter
      .then((instance: HighlighterCore) =>
        instance.codeToHtml(code, {
          lang: language,
          themes: {
            light: "github-light",
            dark: "github-dark"
          }
        })
      )
      .then((result) => {
        if (alive) setHtml(result);
      });
    return () => {
      alive = false;
    };
  }, [code, language]);

  return (
    <div className="code-block group">
      <CopyButton text={code} label="Copy code" />
      {html ? (
        <div dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre>
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
};

const CopyButton = ({ text, label }: { text: string; label: string }) => {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;

  const handleCopy = () => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button className="copy-button" type="button" onClick={handleCopy} aria-label={label}>
      <Icon aria-hidden="true" size={14} />
    </button>
  );
};

const ProjectInfo = () => {
  return (
    <section className="project-info">
      <div className="project-title">
        <div className="project-icon" aria-hidden="true">
          b
        </div>
        <h1>bunook</h1>
      </div>
      <p className="intro">
        bunook is a toolkit to <strong>hack runtime bundles</strong>
      </p>
      <p className="summary">
        by default, you cannot access generated bundle internals. bunook hooks the runtime,
        tracks module factories, and lets you search exports without relying on source code.
      </p>
      <div className="features" aria-label="features">
        {features.map((feature, index) => (
          <React.Fragment key={feature.label}>
            {index > 0 && <div className="divider" />}
            <div className="feature-row">
              <span>{feature.label}</span>
              <span>{feature.detail}</span>
            </div>
          </React.Fragment>
        ))}
      </div>
    </section>
  );
};

const CommandDisplay = () => {
  const [activeTab, setActiveTab] = useState<"command" | "agent">("command");
  const command = activeTab === "command" ? COMMAND : AGENT_PROMPT;

  return (
    <section className="command-display">
      <div className="tabs" role="tablist" aria-label="install modes">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "command"}
          className={activeTab === "command" ? "active" : ""}
          onClick={() => setActiveTab("command")}
        >
          Command line
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "agent"}
          className={activeTab === "agent" ? "active" : ""}
          onClick={() => setActiveTab("agent")}
        >
          Agent prompt
        </button>
      </div>
      <div className="command-box">
        <code>{command}</code>
        <CopyButton text={command} label="Copy command" />
      </div>
    </section>
  );
};

const ActionButtons = () => {
  return (
    <div className="actions">
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="github-pill">
        <span>
          <Star aria-hidden="true" size={14} />
          GitHub
        </span>
        <span className="pill-count">repo</span>
      </a>
    </div>
  );
};

const MarkdownDocs = () => {
  return (
    <article className="docs">
      <div className="docs-title">docs</div>
      <div className="hairline" />
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children, node, ...props }) => {
            const text =
              node?.children?.[0] && "value" in node.children[0] ? node.children[0].value : "";
            const id = String(text)
              .toLowerCase()
              .replace(/\s+/g, "-")
              .replace(/[^\w-]/g, "");
            return (
              <h2 id={id} {...props}>
                {children}
              </h2>
            );
          },
          h3: ({ children, ...props }) => <h3 {...props}>{children}</h3>,
          p: ({ children }) => <p>{children}</p>,
          ul: ({ children }) => <ul>{children}</ul>,
          li: ({ children }) => (
            <li>
              <span aria-hidden="true">-</span>
              <div>{children}</div>
            </li>
          ),
          blockquote: ({ children }) => <blockquote>{children}</blockquote>,
          strong: ({ children }) => <strong>{children}</strong>,
          em: ({ children }) => <em>{children}</em>,
          code: ({ children, className, node, ...props }) => {
            if (!className) {
              return (
                <code className="inline-code" {...props}>
                  {children}
                </code>
              );
            }
            const codeText =
              node?.children?.[0] && "value" in node.children[0] ? node.children[0].value : "";
            return <CodeBlock className={className}>{codeText}</CodeBlock>;
          },
          pre: ({ children }) => <>{children}</>,
          a: ({ href, children }) => (
            <a href={href} target={href?.startsWith("http") ? "_blank" : undefined}>
              {children}
            </a>
          )
        }}
      >
        {docsRaw}
      </ReactMarkdown>
    </article>
  );
};

const App = () => {
  return (
    <div className="site">
      <main>
        <div className="hero-stack">
          <ProjectInfo />
          <CommandDisplay />
          <ActionButtons />
        </div>
        <MarkdownDocs />
      </main>
      <footer>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          <GitBranch aria-hidden="true" size={14} />
          GitHub
        </a>
        <a href={NPM_URL} target="_blank" rel="noopener noreferrer">
          npm
        </a>
      </footer>
    </div>
  );
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
