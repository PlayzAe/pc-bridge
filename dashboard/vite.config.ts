import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Builds one file, ../files/dashboard.html, so people who install PC Bridge never need Node.
// "npm run demo" builds the same app with sample data and no bridge, into demo/.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  define: { __DEMO__: JSON.stringify(mode === "demo") },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: mode === "demo" ? "demo" : "../files", emptyOutDir: false, assetsInlineLimit: 100_000_000, rollupOptions: { input: "dashboard.html" } },
}));
