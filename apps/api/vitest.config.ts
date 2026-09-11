import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The upload -> queue -> status-poll tests spin up a real worker and PDF
    // parsing pipeline; under contention (cold CI runner, parallel test files)
    // the default 5s timeout has been observed to trip even though the actual
    // work finishes in ~1s.
    testTimeout: 15000,
  },
});
