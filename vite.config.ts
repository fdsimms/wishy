import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The web app is served by GitHub Pages at frankiesimms.com/wishy/, so everything lives under /wishy/.
export default defineConfig({
  root: "web",
  base: "/wishy/",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173 },
  test: { root: ".", include: ["server/test/**/*.test.ts"], environment: "node" },
});
