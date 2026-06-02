import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/bunook/",
  plugins: [react()],
  root: "site",
  build: {
    chunkSizeWarningLimit: 650,
    outDir: "../dist-site",
    emptyOutDir: true
  }
});
