import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Builds dist-demo/demo.html: one file that opens with a double click, no install needed.
export default defineConfig({
  envDir: false, // The one-file demo always uses sample data.
  publicDir: false, // The home screen app needs the website, not one file.
  plugins: [react(), viteSingleFile()],
  build: { outDir: "dist-demo", rollupOptions: { input: "demo.html" } },
});
