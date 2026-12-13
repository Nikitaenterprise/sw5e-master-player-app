// Archives the legacy sw5e.com API while it still answers (F-007).
//
// The service is retired, has not been updated since May 2023, and nobody promised to
// keep it alive. Every document our compendium is missing lives there: 1 feat, 41
// features, 2 pieces of equipment, 3 reference tables, plus conditions and skills, which
// we otherwise only have as prose inside chapters (docs/ДАНІ.md, section 5).
//
// Why this is a .bat the owner double-clicks and not something the AI runs: the domain
// is unreachable from the development environment. The proxy there allows package
// registries only, and a request to azurewebsites.net dies before it leaves the machine.
// Checked again on 13.12.2026 from both the container and the VM: no route, no workaround.
//
// The endpoint list is not written out by hand. The API publishes an OpenAPI spec, so we
// read it and take every GET under /api/ that needs no parameters and no request body.
// That way a path we never knew about still gets archived, and nothing is invented.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';

export const BASE = 'https://sw5eapi.azurewebsites.net';
export const SPEC = `${BASE}/swagger/v1/swagger.json`;

/**
 * Paths that are not content: accounts, free-text search, and the /search twins, which
 * want a request body and return the same documents a page at a time.
 */
export const SKIP = ['/api/character', '/api/User', '/api/search'];

/** Whether this path of the spec is a plain list of documents we should archive. */
export function isArchivable(path, operations) {
  if (!path.startsWith('/api/')) return false;
  if (SKIP.includes(path) || path.endsWith('/search')) return false;
  const operation = operations?.get;
  if (operation === undefined || operation.requestBody !== undefined) return false;
  return (operation.parameters ?? []).every((parameter) => parameter.required !== true);
}

/** Every archivable path of an OpenAPI document, in a stable order. */
export function pathsOf(spec) {
  return Object.entries(spec?.paths ?? {})
    .filter(([path, operations]) => isArchivable(path, operations))
    .map(([path]) => path)
    .sort((a, b) => a.localeCompare(b));
}

/** "/api/DataVersion/master" -> "DataVersion-master.json". The API's own spelling is kept. */
export function fileNameOf(path) {
  return `${path.replace(/^\/api\//, '').replace(/\//g, '-')}.json`;
}

/** One request, with two more tries: a sleeping Azure app often wakes up on the retry. */
export async function get(url, attempt = 1, pause = (ms) => new Promise((done) => setTimeout(done, ms))) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    if (attempt >= 3) throw error;
    await pause(2000 * attempt);
    return get(url, attempt + 1, pause);
  }
}

/** The manifest, from what was saved. Keys are Ukrainian, like `vendor/МАНІФЕСТ.json`. */
export function manifestOf(saved, failed, when = new Date(), empty = []) {
  return {
    'що_це': 'Архів старого API sw5e.com. Знято скриптом АРХІВ-API.bat, руками не редагувати.',
    'джерело': BASE,
    'специфікація': SPEC,
    'знято': when.toISOString().slice(0, 10),
    'ендпоінтів': saved.length,
    'байт': saved.reduce((sum, row) => sum + row['байт'], 0),
    'усього_документів': saved.reduce((sum, row) => sum + (row['документів'] ?? 0), 0),
    'файли': saved,
    ...(failed.length > 0 ? { 'не_відповіли': failed } : {}),
    ...(empty.length > 0 ? { 'порожні': empty } : {}),
  };
}

/** How many documents a body holds, when it is a plain array of them. */
export function documentsIn(body) {
  try {
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? parsed.length : null;
  } catch {
    return null;
  }
}

async function main() {
  const out = join(import.meta.dirname, '..', 'vendor', 'legacy-api');
  console.log('');
  console.log('  Архів старого API sw5e.com');
  console.log('  Куди: vendor/legacy-api/');
  console.log('');
  process.stdout.write('  Читаю, що в API взагалі є... ');

  let paths;
  try {
    paths = pathsOf(JSON.parse(await get(SPEC)));
  } catch (error) {
    console.log('не вийшло.');
    console.log('');
    console.log(`  API не відповів: ${error.message}`);
    console.log('  Якщо сервіс вимкнули остаточно — архівувати вже нічого, і це теж відповідь.');
    console.log('  Перевір руками: відкрий у браузері');
    console.log(`  ${BASE}/api/species`);
    console.log('');
    return 1;
  }

  console.log(`знайшов ${paths.length}.`);
  console.log('');
  mkdirSync(out, { recursive: true });

  const saved = [];
  const failed = [];
  const empty = [];
  for (const [index, path] of paths.entries()) {
    const number = String(index + 1).padStart(2, ' ');
    process.stdout.write(`  ${number}/${paths.length}  ${path.padEnd(34)}`);
    try {
      const body = await get(`${BASE}${path}`);
      // An endpoint that answers with nothing gets no file: a 0-byte file in an archive
      // reads as data that was lost, when in truth the API has nothing there (F-007).
      if (body.length === 0) {
        empty.push(path);
        console.log('порожньо — файла не буде');
        continue;
      }
      const file = fileNameOf(path);
      writeFileSync(join(out, file), body, 'utf8');
      const documents = documentsIn(body);
      const bytes = Buffer.byteLength(body, 'utf8');
      saved.push({
        'шлях': path,
        'файл': file,
        'байт': bytes,
        'документів': documents,
        'sha256': createHash('sha256').update(body, 'utf8').digest('hex'),
      });
      console.log(`${(bytes / 1024).toFixed(0)} КБ${documents === null ? '' : `, ${documents} док.`}`);
    } catch (error) {
      failed.push({ 'шлях': path, 'причина': error.message });
      console.log(`НЕ ВІДПОВІВ (${error.message})`);
    }
  }

  const manifest = manifestOf(saved, failed, new Date(), empty);
  writeFileSync(join(out, 'МАНІФЕСТ.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log('');
  console.log(`  Готово: ${saved.length} файлів, ${(manifest['байт'] / 1024 / 1024).toFixed(1)} МБ, ${manifest['усього_документів']} документів.`);
  if (failed.length > 0) console.log(`  Не відповіли: ${failed.length} — список у МАНІФЕСТ.json.`);
  console.log('');
  console.log('  Далі: скажи мені, що архів знято. Я звірю його з компендіумом і доберу');
  console.log('  те, чого нам бракувало (1 умілість, 41 фіча, 2 снаряження, 3 таблиці,');
  console.log('  плюс стани й навички окремими файлами).');
  console.log('');
  return saved.length === 0 ? 1 : 0;
}

if (argv[1] !== undefined && fileURLToPath(import.meta.url) === argv[1]) {
  process.exitCode = await main();
}
