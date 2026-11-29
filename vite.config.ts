import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Where the app finds its server while developing (index.html and api.ts read it). The build for the
// real site sets its own in .github/workflows/pages.yml.
process.env.VITE_API_URL ??= "http://localhost:8787";

// The web app is served by GitHub Pages at frankiesimms.com/wishy/, so everything lives under /wishy/.
export default defineConfig({
  root: "web",
  base: "/wishy/",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173 },
  test: { root: ".", include: ["server/test/**/*.test.ts"], environment: "node" },
});
