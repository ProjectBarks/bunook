import {
  Activity,
  Box,
  Braces,
  CheckCircle2,
  Copy,
  Cpu,
  GitBranch,
  GitPullRequestArrow,
  Layers3,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Webhook,
  Zap
} from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./styles.css";

const capabilities = [
  {
    icon: Radar,
    title: "Runtime capture",
    text: "Attach to active bundle runtimes, register their module maps, and keep the registry observable."
  },
  {
    icon: Search,
    title: "Export search",
    text: "Filter loaded exports by props, predicates, display names, stores, and source fingerprints."
  },
  {
    icon: Zap,
    title: "Lazy waits",
    text: "Resolve when future factories or exports appear, with cancellation and timeout behavior."
  },
  {
    icon: Layers3,
    title: "Chunk loading",
    text: "Ask the runtime to load known entry points and watch the graph expand as chunks register."
  },
  {
    icon: Activity,
    title: "Diagnostics",
    text: "Track events, misses, rejected modules, and runtime state without mutating application code."
  },
  {
    icon: ShieldCheck,
    title: "Safety rails",
    text: "Keep hooks disposable, typed, and covered by contract tests across mocked and generated fixtures."
  }
];

const apis = [
  ["captureRuntime", "Register a runtime and observe factories as they appear."],
  ["findExport", "Return the first loaded export that satisfies a filter."],
  ["findAllExports", "Collect every loaded export matching a query."],
  ["waitForExport", "Subscribe to lazy modules and resolve when a match lands."],
  ["loadChunk", "Trigger runtime chunk loading by entry point or runtime adapter."],
  ["createTestRuntime", "Build deterministic runtimes for tests without a browser."]
];

const stats = [
  ["207", "contract tests"],
  ["16", "test files"],
  ["4/5", "webpack fixtures"],
  ["0", "runtime globals required"]
];

function App() {
  return (
    <main>
      <div className="mesh" aria-hidden="true" />
      <header className="nav">
        <a className="brand" href="#top" aria-label="Bunook home">
          <span className="mark">
            <Webhook size={18} strokeWidth={2.4} />
          </span>
          <span>bunook</span>
        </a>
        <nav aria-label="Primary navigation">
          <a href="#install">install</a>
          <a href="#api">api</a>
          <a href="#proof">proof</a>
          <a className="icon-link" href="https://github.com/ProjectBarks/bunook" aria-label="GitHub repository">
            <GitBranch size={18} />
          </a>
        </nav>
      </header>

      <section className="hero" id="top">
        <div className="eyebrow">
          <Terminal size={15} />
          runtime bundle intrusion kit
        </div>
        <h1>bunook is a toolkit to hack runtime bundles</h1>
        <p className="lead">
          Find the active webpack runtime, observe module factories, raid loaded exports, and wait for lazy chunks from TypeScript without hardcoding an app.
        </p>

        <div className="command-row" id="install">
          <code>npm install bunook</code>
          <button type="button" aria-label="Copy install command">
            <Copy size={16} />
          </button>
        </div>

        <div className="signal-line">
          <span><CheckCircle2 size={15} /> ESM package</span>
          <span><CheckCircle2 size={15} /> typed exports</span>
          <span><CheckCircle2 size={15} /> GitHub Pages docs</span>
        </div>
      </section>

      <section className="terminal-window" aria-label="Example flow">
        <div className="terminal-top">
          <span />
          <span />
          <span />
          <strong>bundle session</strong>
        </div>
        <div className="terminal-body">
          <p><span className="prompt">$</span> hook active runtime</p>
          <p><span className="muted">capture</span> module map registered before execution</p>
          <p><span className="prompt">$</span> raid exports by shape</p>
          <p><span className="muted">match</span> store, component, and helper exports surfaced</p>
          <p><span className="prompt">$</span> wait for lazy chunk</p>
          <p><span className="muted">resolve</span> async module observed and typed</p>
        </div>
      </section>

      <section className="section" id="capabilities">
        <div className="section-heading">
          <Braces size={18} />
          <h2>Built for bundle spelunking</h2>
        </div>
        <div className="cap-grid">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <article className="cap-card" key={item.title}>
                <Icon size={20} />
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section split" id="api">
        <div>
          <div className="section-heading">
            <Box size={18} />
            <h2>Small API, sharp hooks</h2>
          </div>
          <p>
            Bunook keeps the public surface narrow: capture, search, wait, load, and test. Each function is typed around runtime adapters instead of product-specific assumptions.
          </p>
        </div>
        <div className="api-list">
          {apis.map(([name, text]) => (
            <div className="api-row" key={name}>
              <code>{name}</code>
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="section proof" id="proof">
        <div className="section-heading">
          <Cpu size={18} />
          <h2>Test-backed by real generated fixtures</h2>
        </div>
        <div className="stats">
          {stats.map(([value, label]) => (
            <div className="stat" key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <footer>
        <span><Sparkles size={15} /> bundle hooks for hostile module graphs</span>
        <a href="https://github.com/ProjectBarks/bunook">
          <GitPullRequestArrow size={16} />
          GitHub
        </a>
      </footer>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
