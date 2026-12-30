import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Playwright specs live in `e2e` folders and are run separately.
    projects: [
      {
        test: {
          name: "node",
          environment: "node",
          include: ["packages/*/{src,test}/**/*.test.ts", "apps/worker/{src,test}/**/*.test.ts"],
        },
      },
      // Picks up apps/web once it has its own Vite config.
      "apps/web/vite.config.*",
    ],
  },
});
