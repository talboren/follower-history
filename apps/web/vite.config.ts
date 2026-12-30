import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { sampleApi } from "./dev/plugin.ts";

// `API_URL=http://localhost:8787 pnpm dev` uses a running Worker instead of sample data.
const api = process.env.API_URL;
const proxy = api
  ? Object.fromEntries(["/api/", "/og/", "/embed/"].map((path) => [path, api]))
  : undefined;

export default defineConfig({
  plugins: [react(), api ? null : sampleApi()],
  server: { proxy },
  preview: { proxy },
  build: { target: "es2023" },
  test: { name: "web", environment: "node", include: ["test/**/*.test.ts"] },
});
