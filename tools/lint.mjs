// The linter, as a step of `npm run check` (F-206). What it looks for is in .oxlintrc.json.
//
// A step of its own and not a bare `oxlint` in package.json for one case: somebody took the
// new version and did not reinstall. Then the system would say "oxlint is not recognized",
// and the owner would look for a fault that is not there.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const linter = join(root, 'node_modules', 'oxlint', 'bin', 'oxlint');
// The browser's driver (F-199) is asked for here too: better now than after all the tests.
const needed = ['oxlint', 'oxlint-tsgolint', 'playwright-core'].map((name) => join(root, 'node_modules', name));
if (!needed.every((path) => existsSync(path))) {
  console.error('\n  Зʼявився новий інструмент перевірки, а його ще не встановлено.');
  console.error('  Запусти ВСТАНОВИТИ.bat (на Mac — ВСТАНОВИТИ.command) і перевір ще раз.\n');
  process.exit(1);
}
const { status } = spawnSync(process.execPath, [linter, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
process.exit(status ?? 1);
