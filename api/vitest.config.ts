// Test settings. Tests use the real Postgres and Redis started by docker compose.
// Read by `npm test`.
import { defineConfig } from "vitest/config";
import { testEnvironment } from "./tests/test-database.ts";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Tests get their own database, so the running worker cannot touch their orders.
    env: testEnvironment(),
    globalSetup: ["tests/test-database.ts"],
    // Test files share one database, so they run one after another.
    fileParallelism: false,
  },
});
