import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(here, "ui"),
  plugins: [react()],
  build: {
    outDir: path.join(here, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.join(here, "ui", "index.html"),
        render: path.join(here, "ui", "render.html"),
      },
    },
  },
  server: {
    fs: { allow: [here] },
  },
});
