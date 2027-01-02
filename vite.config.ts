import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { securityPolicy } from "./vite.policy.ts";

const portals = ["student", "cashier", "library", "sbo", "csc", "dean", "registrar", "mis"];

export default defineConfig({
  appType: "mpa",
  base: "./",
  plugins: [react(), securityPolicy()],
  build: {
    rollupOptions: {
      input: {
        directory: resolve(import.meta.dirname, "index.html"),
        ...Object.fromEntries(portals.map((p) => [p, resolve(import.meta.dirname, p, "index.html")])),
      },
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
