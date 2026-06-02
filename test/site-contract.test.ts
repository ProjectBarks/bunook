import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sitePackageJson from "../site/package.json" with { type: "json" };

const root = fileURLToPath(new URL("..", import.meta.url));
const pagesWorkflow = readFileSync(`${root}/.github/workflows/pages.yml`, "utf8");
const siteHtml = readFileSync(`${root}/site/index.html`, "utf8");
const siteViteConfig = readFileSync(`${root}/site/vite.config.ts`, "utf8");
const siteMain = readFileSync(`${root}/site/src/main.tsx`, "utf8");
const siteStyles = readFileSync(`${root}/site/src/styles.css`, "utf8");
const siteDocs = readFileSync(`${root}/site/src/docs.md`, "utf8");
const repoNotice = readFileSync(`${root}/THIRD_PARTY_NOTICES.md`, "utf8");
const siteNotice = readFileSync(`${root}/site/public/THIRD_PARTY_NOTICES.txt`, "utf8");
const readme = readFileSync(`${root}/README.md`, "utf8");

describe("docs site contract", () => {
  it("brands the site as Bunook and describes bundle hacking", () => {
    expect(siteHtml).toContain("<title>Bunook");
    expect(siteHtml).toContain("hack runtime bundles");
  });

  it("builds for the GitHub Pages project path", () => {
    expect(siteViteConfig).toContain('base: "/bunook/"');
  });

  it("uses a dedicated site package manifest", () => {
    expect(sitePackageJson.private).toBe(true);
    expect(sitePackageJson.scripts.build).toBe("vite build --config vite.config.ts");
  });

  it("deploys the built site with GitHub Pages actions", () => {
    expect(pagesWorkflow).toContain("actions/configure-pages");
    expect(pagesWorkflow).toContain("actions/upload-pages-artifact");
    expect(pagesWorkflow).toContain("actions/deploy-pages");
    expect(pagesWorkflow).toContain("pnpm site:build");
  });

  it("uses the narrow markdown-driven docs structure", () => {
    expect(siteMain).toContain("ReactMarkdown");
    expect(siteMain).toContain("ProjectInfo");
    expect(siteMain).toContain("CommandDisplay");
    expect(siteMain).toContain("ActionButtons");
    expect(siteMain).toContain("docsRaw");
    expect(siteStyles).toContain("--spacing-page: 28.1875rem");
    expect(siteStyles).toContain("--font-mono-value");
  });

  it("keeps public docs in the approved section order", () => {
    expect(siteDocs).toContain("## warning");
    expect(siteDocs).toContain("## install");
    expect(siteDocs).toContain("## how it works & motivation");
    expect(siteDocs).toContain("## how to use");
    expect(siteDocs).toContain("## api reference");
    expect(siteDocs).not.toContain("## testing");
    expect(siteDocs).not.toContain("## misc");
  });

  it("matches the terse lowercase writing style", () => {
    expect(siteMain).toContain("bunook is a toolkit to");
    expect(siteMain).toContain("hack runtime bundles");
    expect(siteDocs).toContain("by default, you cannot access generated bundle internals.");
    expect(siteDocs).toContain("bunook gives you a stable, tested interface");
  });

  it("documents practical usage examples for each major API family", () => {
    for (const text of [
      "import { createBunook, Filters } from \"bunook\";",
      "waitForRuntime",
      "findOrThrow",
      "findWithMeta",
      "waitForWithMeta",
      "captureFromChunkArray",
      "Filters.props",
      "Filters.reactComponentSource",
      "findBulk",
      "waitFor",
      "loadChunkEntry",
      "bunook/core",
      "loadSourceDerivedChunkEntry",
      "lazyProxy",
      "bunook/testing",
      "createSyntheticRuntime"
    ]) {
      expect(siteDocs).toContain(text);
      expect(readme).toContain(text);
    }
  });

  it("explains stable interface over unstable runtime internals", () => {
    expect(siteDocs).toContain("bunook is the stable interface.");
    expect(readme).toContain("bunook's public api is intended to be the stable part.");
    expect(siteDocs).toContain("webpack and the target application can still change outside bunook's control.");
    expect(readme).toContain("outside bunook's control");
    expect(siteDocs).toContain("bunook reduces that risk");
    expect(readme).toContain("bunook exists to reduce that instability");
  });

  it("compares scope with moduleRaid", () => {
    expect(siteDocs).toContain("## compared to moduleRaid");
    expect(readme).toContain("## compared to moduleRaid");
    expect(siteDocs).toContain("| capability | moduleRaid | bunook |");
    expect(readme).toContain("| capability | moduleRaid | bunook |");
  });

  it("does not document deprecated root names", () => {
    for (const text of [
      "filters.byWrappedComponentSource",
      "filters.byStoreName",
      "lazyComponent",
      "includeMetadata"
    ]) {
      expect(siteDocs).not.toContain(text);
      expect(readme).not.toContain(text);
    }
  });

  it("keeps the README structured like the public docs", () => {
    expect(readme).toContain("> [!WARNING]");
    expect(readme).toContain("bunook is a toolkit to **hack runtime bundles**");
    expect(readme).toContain("## how it works & motivation");
    expect(readme).toContain("## how to use");
    expect(readme).toContain("## api reference");
  });

  it("keeps website adaptation attribution outside the public docs sections", () => {
    expect(repoNotice).toContain("MIT-licensed bippy website");
    expect(siteNotice).toContain("Copyright 2024 Aiden Bai");
    expect(siteDocs).not.toContain("MIT-licensed bippy website");
  });
});
