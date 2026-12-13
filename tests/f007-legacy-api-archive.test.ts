// Test for F-007. The legacy sw5e.com API gets archived while it still answers.
//
// What cannot be tested here: the download itself. The domain is unreachable from the
// development environment (that is the whole reason the archive is a .bat the owner
// double-clicks), and on his own machine it IS reachable — so a test that called the real API
// would either always fail here or pull 15 MB there. Neither is a test.
//
// So what is held instead is everything that decides whether the download is correct:
// which endpoints are picked out of the API's own OpenAPI spec, what the files are named,
// what the manifest says, and that a dead service ends in a clear refusal rather than a
// half-written archive. The spec fragment below is copied from the real one, read through
// the owner's browser on 13.12.2026.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const script = join(root, 'tools', 'archive-legacy-api.mjs');

interface Archive {
  BASE: string;
  SKIP: string[];
  isArchivable: (path: string, operations: unknown) => boolean;
  pathsOf: (spec: unknown) => string[];
  fileNameOf: (path: string) => string;
  get: (url: string, attempt?: number, pause?: (ms: number) => Promise<void>) => Promise<string>;
  manifestOf: (saved: Record<string, unknown>[], failed: Record<string, unknown>[], when?: Date, empty?: string[]) => Record<string, unknown>;
  documentsIn: (body: string) => number | null;
}

const load = async (): Promise<Archive> =>
  (await import(pathToFileURL(script).href)) as unknown as Archive;

/** A plain list endpoint, as the real spec writes one. */
const list = { get: { tags: ['X'], parameters: [{ name: 'language', in: 'query', required: false }] } };

describe('F-007 · архів старого API', () => {
  it('скрипт на місці, і .bat спершу перевіряє версію Node', () => {
    expect(existsSync(script), 'немає tools/archive-legacy-api.mjs').toBe(true);
    const bat = join(root, 'АРХІВ-API.bat');
    expect(existsSync(bat), 'немає АРХІВ-API.bat').toBe(true);
    const text = readFileSync(bat, 'utf8');
    const checksNode = Math.max(text.indexOf('check-node.mjs'), 0);
    const runsScript = text.indexOf('archive-legacy-api.mjs');
    expect(checksNode, 'у .bat немає перевірки версії Node').toBeGreaterThan(0);
    expect(runsScript, '.bat не запускає скрипт').toBeGreaterThan(checksNode);
  });

  it('бере зі специфікації прості GET і не бере чужого', async () => {
    const { isArchivable } = await load();
    expect(isArchivable('/api/species', list), 'простий список').toBe(true);
    expect(isArchivable('/api/conditions', list), 'стани — те, чого нам бракує').toBe(true);
    expect(isArchivable('/api/species/search', list), 'двійник /search').toBe(false);
    expect(isArchivable('/api/character', list), 'чужі персонажі').toBe(false);
    expect(isArchivable('/api/User', list), 'акаунти').toBe(false);
    expect(isArchivable('/api/search', list), 'пошук').toBe(false);
    expect(isArchivable('/swagger/v1/swagger.json', list), 'не /api/').toBe(false);
    expect(isArchivable('/api/x', { get: { requestBody: {} } }), 'треба тіло запиту').toBe(false);
    expect(isArchivable('/api/x', { get: { parameters: [{ name: 'id', required: true }] } }), 'треба параметр').toBe(false);
    expect(isArchivable('/api/x', { post: {} }), 'не GET').toBe(false);
  });

  it('на справжній специфікації дає ті ендпоінти, по які ми йдемо', async () => {
    const { pathsOf } = await load();
    const spec = {
      paths: {
        '/api/archetype': list,
        '/api/background': list,
        '/api/background/search': list,
        '/api/conditions': list,
        '/api/skills': list,
        '/api/Feat': list,
        '/api/Feature': list,
        '/api/equipment': list,
        '/api/ReferenceTable': list,
        '/api/DataVersion/master': list,
        '/api/character': list,
        '/api/User': list,
      },
    };
    const paths = pathsOf(spec);
    // Every one of the six gaps listed in docs/ДАНІ.md has to be on the list.
    for (const must of ['/api/conditions', '/api/skills', '/api/Feat', '/api/Feature', '/api/equipment', '/api/ReferenceTable']) {
      expect(paths, `бракує ${must}`).toContain(must);
    }
    expect(paths).not.toContain('/api/character');
    expect(paths).not.toContain('/api/background/search');
    expect(paths, 'порядок мусить бути сталий').toEqual([...paths].sort((a, b) => a.localeCompare(b)));
  });

  it('імена файлів зберігають написання самого API', async () => {
    const { fileNameOf } = await load();
    expect(fileNameOf('/api/species')).toBe('species.json');
    expect(fileNameOf('/api/StarshipVenture')).toBe('StarshipVenture.json');
    expect(fileNameOf('/api/DataVersion/master')).toBe('DataVersion-master.json');
  });

  it('рахує документи лише там, де це справді список', async () => {
    const { documentsIn } = await load();
    expect(documentsIn('[{"a":1},{"a":2}]')).toBe(2);
    expect(documentsIn('{"a":1}')).toBe(null);
    expect(documentsIn('не json')).toBe(null);
  });

  it('маніфест каже, скільки чого знято, і мовчить про невдачі, коли їх немає', async () => {
    const { manifestOf } = await load();
    const saved = [
      { 'шлях': '/api/skills', 'файл': 'skills.json', 'байт': 5164, 'документів': 18, 'sha256': 'a' },
      { 'шлях': '/api/conditions', 'файл': 'conditions.json', 'байт': 9541, 'документів': 16, 'sha256': 'b' },
    ];
    const clean = manifestOf(saved, [], new Date('2026-12-13T00:00:00Z'));
    expect(clean['ендпоінтів']).toBe(2);
    expect(clean['байт']).toBe(14705);
    expect(clean['усього_документів']).toBe(34);
    expect(clean['знято']).toBe('2026-12-13');
    expect(Object.keys(clean), 'без невдач — без розділу про них').not.toContain('не_відповіли');
    const broken = manifestOf(saved, [{ 'шлях': '/api/power', 'причина': 'HTTP 500' }], new Date());
    expect(broken['не_відповіли']).toHaveLength(1);
    expect(Object.keys(broken), 'без порожніх — без розділу про них').not.toContain('порожні');
    const withEmpty = manifestOf(saved, [], new Date(), ['/api/DataVersion/master']);
    expect(withEmpty['порожні'], 'порожню відповідь треба назвати, а не лишати 0-байтовий файл')
      .toEqual(['/api/DataVersion/master']);
  });

  it('кожен файл архіву збігається зі своєю сумою в маніфесті', () => {
    // The point of the manifest. It already earned its keep once: git normalised the line
    // endings of Credit.json on commit, so the clone's bytes stopped matching the sum
    // while the working copy still matched. `vendor/legacy-api/** -text` fixes that, and
    // this check is what notices if anything like it happens again.
    const dir = join(root, 'vendor', 'legacy-api');
    if (!existsSync(dir)) return; // Not taken yet: that is not a reason to fail.
    const manifest = JSON.parse(readFileSync(join(dir, 'МАНІФЕСТ.json'), 'utf8')) as {
      'файли': { 'файл': string; 'байт': number; 'sha256': string }[];
    };
    const wrong: string[] = [];
    for (const row of manifest['файли']) {
      const file = join(dir, row['файл']);
      if (!existsSync(file)) {
        wrong.push(`${row['файл']} — у маніфесті є, на диску немає`);
        continue;
      }
      const bytes = readFileSync(file);
      const sum = createHash('sha256').update(bytes).digest('hex');
      if (sum !== row['sha256']) wrong.push(`${row['файл']} — сума не та, що в маніфесті`);
      if (bytes.length !== row['байт']) wrong.push(`${row['файл']} — розмір не той, що в маніфесті`);
    }
    expect(wrong, `архів зіпсований:\n${wrong.join('\n')}`).toEqual([]);
    const listed = new Set(manifest['файли'].map((row) => row['файл']));
    const extra = readdirSync(dir).filter((name) => name !== 'МАНІФЕСТ.json' && !listed.has(name));
    expect(extra, `у теці є файли, яких маніфест не знає: ${extra.join(', ')}`).toEqual([]);
  });

  it('порожня відповідь не лишає 0-байтового файла', () => {
    const text = readFileSync(script, 'utf8');
    const guard = text.indexOf('body.length === 0');
    const write = text.indexOf('writeFileSync(join(out, file)');
    expect(guard, 'немає перевірки на порожню відповідь').toBeGreaterThan(0);
    expect(write, 'перевірка мусить стояти перед записом файла').toBeGreaterThan(guard);
  });

  it('мертвий сервіс — три спроби й зрозуміла відмова, а не півархіву', async () => {
    const { get } = await load();
    const original = globalThis.fetch;
    let tries = 0;
    globalThis.fetch = (async () => {
      tries += 1;
      throw new Error('fetch failed');
    }) as typeof fetch;
    try {
      await expect(get('https://example.invalid/api/species', 1, async () => {})).rejects.toThrow('fetch failed');
      expect(tries, 'мусить бути рівно три спроби').toBe(3);
    } finally {
      globalThis.fetch = original;
    }
    // A refusal has to tell the person what to do and leave no half-written folder behind.
    const text = readFileSync(script, 'utf8');
    expect(text).toContain('API не відповів');
    expect(text.indexOf('mkdirSync(out'), 'теку створюємо лише після того, як специфікація прочиталась')
      .toBeGreaterThan(text.indexOf('API не відповів'));
  });

  it('503 від сплячого Azure — теж три спроби, бо застосунок прокидається', async () => {
    const { get } = await load();
    const original = globalThis.fetch;
    let tries = 0;
    globalThis.fetch = (async () => {
      tries += 1;
      return new Response('', { status: 503 });
    }) as typeof fetch;
    try {
      await expect(get('https://example.invalid/api/species', 1, async () => {})).rejects.toThrow('HTTP 503');
      expect(tries).toBe(3);
    } finally {
      globalThis.fetch = original;
    }
  });
});
