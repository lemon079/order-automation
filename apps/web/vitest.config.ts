import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    // Vitest and Playwright both own `.spec.ts` files in this app. Playwright's
    // live in ./tests (see playwright.config.ts `testDir`); without this
    // exclude, `vitest run` collects them and each fails with "test.use() was
    // not expected to be called here" — 11 noisy failures that were never real.
    // Unit tests live in `__tests__` folders beside the code they cover.
    // Globbed with `**/` because the exclude resolves against wherever vitest
    // was invoked from, not against this file — a bare "tests/**" silently
    // matches nothing when the suite is run from the repo root.
    exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/tests/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
