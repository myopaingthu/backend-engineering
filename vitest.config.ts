import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["app/test/**/*.test.ts"],
    globalSetup: "app/test/globalSetup.ts",
    fileParallelism: false, // the files share one database
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://app:app@localhost:5432/ticketrush_test",
      REDIS_URL: process.env.TEST_REDIS_URL ?? "redis://localhost:6379/1", // database 1, away from dev data
      RATE_LIMIT_PER_MINUTE: "100000",
    },
  },
});
