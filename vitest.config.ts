import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "server/tests/**/*.test.ts"],
    hookTimeout: 240000,
    testTimeout: 30000,
  },
});

