// Test for F-147. Node of the right version travels with the project.
//
// The stack moved to Node 26 (rule 10 of CLAUDE.md), and the owner's machine had an
// older one — which means every launcher stops with "install a newer Node" and there
// is no session. Installing Node needs a download and an installer; the owner should
// not have to do either half an hour before the game.
//
// So a copy of Node for Windows can sit in `.node26` beside the project, and every
// `.bat` puts it first on PATH when it is there. Nothing changes for a machine whose
// own Node is new enough, and the copy never reaches git.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (name: string): string => readFileSync(join(root, name), 'utf8');
const bats = readdirSync(root).filter((f) => f.endsWith('.bat'));

describe('F-147 Node поруч із проєктом', () => {
  it('усі запускачі Windows беруть місцевий Node, коли він є', () => {
    expect(bats.length, 'запускачів .bat має бути більше одного').toBeGreaterThan(1);
    for (const bat of bats) {
      const text = read(bat);
      const line = text.indexOf('.node26\\node.exe');
      expect(line, `${bat} не знає про місцевий Node`).toBeGreaterThan(-1);
      expect(text).toContain('set "PATH=%~dp0.node26;%PATH%"');
      // PATH must be set before anything asks Node its version, or the check still
      // sees the old one and stops the launcher.
      const check = text.indexOf('node tools\\check-node.mjs');
      if (check !== -1) expect(line, `${bat}: PATH мусить стояти перед перевіркою Node`).toBeLessThan(check);
      for (const later of ['npm install', 'npm ci', 'npm start', 'npm run check', 'npm run build']) {
        const at = text.indexOf(later);
        if (at !== -1) expect(line, `${bat}: PATH мусить стояти перед «${later}»`).toBeLessThan(at);
      }
    }
  });

  it('місцевий Node не їде в git', () => {
    expect(read('.gitignore')).toContain('.node26/');
  });

  it('умова «коли він є» справжня: без теки запускач працює як раніше', () => {
    for (const bat of bats) {
      // `if exist` and nothing else: a machine without the folder goes on to the
      // system Node and the old message.
      expect(read(bat), `${bat} мусить перевіряти наявність, а не вимагати теку`)
        .toContain('if exist "%~dp0.node26\\node.exe"');
    }
  });

  it('новий компʼютер знає, звідки взяти Node', () => {
    const start = read('docs/СТАРТ-НА-НОВОМУ-КОМПІ.md');
    expect(start).toContain('.node26');
  });
});
