import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // The Node entry requires the native `canvas` package. Tests run in
      // jsdom, so use the browser build that Karma resolved before.
      konva: path.join(root, "node_modules/konva/lib/index.js"),
    },
  },
  test: {
    coverage: {
      // Minimum coverage for `npm run test:ci`, measured over every file in
      // src/app (see coverageInclude in angular.json), not only the files a
      // spec imports. Each value sits just below what the suite reaches.
      // Raise them when coverage grows; don't lower them to get a PR through.
      thresholds: {
        statements: 18,
        branches: 19,
        functions: 16,
        lines: 18,
        // Plain logic is cheap to test, so it gets its own, higher floors.
        "src/app/utility/**": {
          statements: 71,
          branches: 64,
          functions: 74,
          lines: 71,
        },
        "src/app/models/**": {
          statements: 40,
          branches: 24,
          functions: 33,
          lines: 40,
        },
        "src/app/services/**": {
          statements: 15,
          branches: 17,
          functions: 6,
          lines: 14,
        },
      },
    },
  },
});
