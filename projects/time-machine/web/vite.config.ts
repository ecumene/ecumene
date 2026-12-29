import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { histories, publishable } from "./tools/publishable.mjs";

declare const process: { env: Record<string, string | undefined> };
// TM_PORT runs a second server beside the first; TM_QUIET stops it reloading open pages when files change, for taking pictures.
const port = Number(process.env.TM_PORT ?? 5190);

export default defineConfig({
  base: "./",
  define: { HISTORIES: JSON.stringify(histories()) },
  plugins: [react(), publishable()],
  cacheDir: `node_modules/.vite-${port}`,
  server: { port, strictPort: true, ...(process.env.TM_QUIET ? { hmr: false } : {}) },
  preview: { port: 5191, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
});
