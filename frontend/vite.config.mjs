import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(here, "src") } },
  server: { port: 3000, proxy: { "/api": "http://localhost:8001" } },
  preview: { port: 3000, proxy: { "/api": "http://localhost:8001" } },
  build: { outDir: "build" },
});
