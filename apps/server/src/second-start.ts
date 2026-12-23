// A second double-click on a launcher (F-216).
//
// The black window of the first one hides behind others, the owner forgets it and starts
// again. The second server then found the port taken and died with a stack trace in English
// — and before dying it had already done its start: a demo wipes its folder (the running
// demo's log with it), a game writes the log's choices into the characters' files next to
// the server that is writing them too. So the port is asked about first, before anything is
// read or wiped, and the answer is said in words.
//
// What is on the port decides what happens. The same Holotable in the same mode: its page
// is opened, a second one is not started. A demo where a game is wanted, or a game where a
// demo is: refused, because the game would be written into the demo's throwaway log, or the
// demo's buttons would change the real characters. The look gallery talks to no server, so
// it opens on any Holotable. Anything else on the port: said so.
import { createServer } from 'node:net';
import { get } from 'node:http';

/** The exit code of a start that found the port taken; the hot mode stops on it too. */
export const PORT_TAKEN = 3;

/** Who holds the port. `demo: null` — a Holotable from before F-216, which does not say. */
export type Holder = { kind: 'free' } | { kind: 'holotable'; demo: boolean | null } | { kind: 'other' };

/** What the launcher asked for: demo or game, and which page to open (empty — none). */
export interface Wanted {
  demo: boolean;
  open: string;
  port: number;
}

export interface Decision {
  /** The page of the running server to open in the browser, or null. */
  open: string | null;
  lines: string[];
}

/** Pages that open no socket: whatever the running server is, nothing gets written (F-189). */
const SOCKETLESS = ['/looks.html'];

/** Whether the port can be listened on, tried the way the server listens: on every address. */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
}

/** The running server's /health, if it is ours. Plain http without keep-alive: the window must close at once. */
function health(port: number): Promise<{ alive?: unknown; demo?: unknown } | null> {
  return new Promise((resolve) => {
    const request = get({ host: '127.0.0.1', port, path: '/health', agent: false, timeout: 2000 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { body += chunk; });
      response.on('end', () => {
        try {
          resolve(JSON.parse(body) as { alive?: unknown; demo?: unknown });
        } catch {
          resolve(null);
        }
      });
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
  });
}

/** Who holds the port: nobody, a Holotable server (in which mode), or some other program. */
export async function whoHolds(port: number): Promise<Holder> {
  if (await portFree(port)) return { kind: 'free' };
  const said = await health(port);
  if (said?.alive !== true) return { kind: 'other' };
  return { kind: 'holotable', demo: typeof said.demo === 'boolean' ? said.demo : null };
}

/** What a launcher does when the port is taken: which page to open, and what to tell the owner. */
export function secondStart(want: Wanted, holder: Exclude<Holder, { kind: 'free' }>): Decision {
  if (holder.kind === 'other') {
    return {
      open: null,
      lines: [
        `Порт ${String(want.port)} тримає інша програма, не Holotable, — тому сервер не стартує.`,
        'Найпростіше — перезавантажити компʼютер. Не допомогло — покажи цей текст тому, хто допомагає з компʼютером.',
      ],
    };
  }
  const page = want.open === '' ? null : want.open;
  const socketless = page !== null && SOCKETLESS.includes(page.split('?')[0] ?? '');
  if (holder.demo === want.demo || socketless) {
    return {
      open: page,
      lines: [
        'Holotable уже працює — в іншому чорному вікні, воно могло сховатись за іншими.',
        page === null ? 'Другий не запускаю.' : 'Другий не запускаю, відкриваю той, що працює.',
        'Перезапустити: закрий те вікно й запусти цей файл ще раз.',
      ],
    };
  }
  if (holder.demo === true) {
    return {
      open: null,
      lines: [
        'Уже працює ДЕМО — ВИГЛЯДИ чи ТЕСТ-4-ЕКРАНИ, в іншому чорному вікні.',
        'Справжню гру поверх нього не запускаю: усе записане за столом пішло б у демо-журнал, який зникає.',
        'Закрий чорне вікно демо й запусти цей файл ще раз.',
      ],
    };
  }
  if (holder.demo === false) {
    return {
      open: null,
      lines: [
        'Зараз іде справжня гра — ЗАПУСТИТИ, в іншому чорному вікні.',
        'Демо поверх неї не запускаю: його кнопки змінили б справжніх персонажів.',
        'Коли гра скінчиться, закрий її чорне вікно й запусти цей файл ще раз.',
      ],
    };
  }
  return {
    open: null,
    lines: [
      'Holotable уже працює в іншому чорному вікні — старої версії, яка не каже, гра це чи демо.',
      'Закрий те вікно й запусти цей файл ще раз.',
    ],
  };
}
