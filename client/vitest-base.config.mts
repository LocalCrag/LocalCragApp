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
        statements: 41,
        branches: 40,
        functions: 40,
        lines: 41,
        // Plain logic is cheap to test, so it gets its own, higher floors.
        "src/app/utility/**": {
          statements: 85,
          branches: 78,
          functions: 89,
          lines: 85,
        },
        "src/app/models/**": {
          statements: 86,
          branches: 75,
          functions: 79,
          lines: 86,
        },
        "src/app/services/**": {
          statements: 70,
          branches: 68,
          functions: 70,
          lines: 69,
        },
        "src/app/guards/**": {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
      },
    },
  },
});
