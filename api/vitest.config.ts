import { defineConfig } from "vitest/config";
import { testEnvironment } from "./tests/test-database.ts";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    env: testEnvironment(),
    globalSetup: ["tests/test-database.ts"],
    fileParallelism: false,
  },
});
