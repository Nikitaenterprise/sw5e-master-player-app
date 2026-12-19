// The tests that press buttons in a real browser (F-199). Apart from the others, because they
// need the built client: `npm run check` builds it first and runs these last.
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { findBrowser } from './tools/print-snapshots.js';

// Said here and not in the tests: what a skipped test prints, nobody sees.
if (findBrowser(process.platform, process.env, existsSync) === null) {
  console.log('\n  Кнопки в браузері не перевірено: на цьому компʼютері немає ні Chrome, ні Edge.\n');
}

export default defineConfig({
  test: {
    include: ['tests/browser/*.browser.ts'],
    testTimeout: 90_000,
    hookTimeout: 60_000,
  },
});
