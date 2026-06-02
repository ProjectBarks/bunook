import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sitePackageJson from "../site/package.json" with { type: "json" };

const root = fileURLToPath(new URL("..", import.meta.url));
const pagesWorkflow = readFileSync(`${root}/.github/workflows/pages.yml`, "utf8");
const siteHtml = readFileSync(`${root}/site/index.html`, "utf8");
const siteViteConfig = readFileSync(`${root}/site/vite.config.ts`, "utf8");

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
});
