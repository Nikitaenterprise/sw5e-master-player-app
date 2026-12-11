// Test settings. Only the time limits differ from Vitest's defaults (F-150).
//
// A server test starts a whole server: it reads the rules and every character, and the
// test files run in parallel, one per processor. On a busy machine that takes seconds,
// and Vitest's own limit of 5 seconds per test then failed tests that were right, only
// slow — while the tests themselves were written to wait up to 8 or 10 seconds for an
// answer. A limit matters only when something hangs, so it is generous (a minute: the
// slowest tests wait up to 30 seconds for a separate server process to start): a passing test
// does not get slower because of it.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
