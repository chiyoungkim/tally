import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // Tests run on the offline-capable "client" engine build (scripts/generate-test-client.mjs,
      // run from global-setup). Production keeps the normal generated client.
      "@prisma/client": path.resolve(__dirname, "node_modules/.prisma-test/client"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["src/test/global-setup.ts"],
    // One shared throwaway Postgres: keep DB-backed files from interleaving.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});
