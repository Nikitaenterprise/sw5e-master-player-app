// The owner's ticks and comments in the look gallery (F-189).
//
// They live in this browser's localStorage, like "we are here" of F-161, and never in the
// event log: a liked look is not something that happened at the table. One button saves
// a summary file, so the choice survives a cleared browser.

export const CHOICES_KEY = 'holotable.looks.v1';

export interface Choice {
  liked: boolean;
  note: string;
}

export type Choices = Record<string, Choice>;

interface Store { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }

/** What was saved, or nothing. A damaged or foreign value is ignored, never thrown at the owner. */
export function loadChoices(store: Pick<Store, 'getItem'>): Choices {
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(CHOICES_KEY) ?? '{}');
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Choices = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const { liked, note } = value as { liked?: unknown; note?: unknown };
    out[id] = { liked: liked === true, note: typeof note === 'string' ? note : '' };
  }
  return out;
}

/** Writes every choice that says something; untouched looks are not stored. */
export function saveChoices(store: Pick<Store, 'setItem'>, choices: Choices): void {
  const kept: Choices = {};
  for (const [id, c] of Object.entries(choices)) if (c.liked || c.note.trim() !== '') kept[id] = c;
  try {
    store.setItem(CHOICES_KEY, JSON.stringify(kept));
  } catch {
    // Private mode or a full disk: the page keeps working, the summary file still saves it.
  }
}

/** The choices with one look changed. */
export function withChoice(choices: Choices, id: string, change: Partial<Choice>): Choices {
  const before = choices[id] ?? { liked: false, note: '' };
  return { ...choices, [id]: { ...before, ...change } };
}

const two = (n: number): string => String(n).padStart(2, '0');

/** "19.12.2026 14:05" */
function stamp(when: Date): string {
  return `${two(when.getDate())}.${two(when.getMonth() + 1)}.${String(when.getFullYear())} ${two(when.getHours())}:${two(when.getMinutes())}`;
}

/** The file the summary is saved as. */
export function summaryFileName(when: Date): string {
  return `вигляди-підсумок-${String(when.getFullYear())}-${two(when.getMonth() + 1)}-${two(when.getDate())}.txt`;
}

/**
 * The summary as the owner reads it: the ticked looks in gallery order with their comments,
 * then the commented ones without a tick. In gallery order, not by preference — the page
 * ranks nothing.
 */
export function summaryText(choices: Choices, looks: { id: string; name: string; shader: boolean }[], when: Date): string {
  const line = (n: number, l: { name: string; shader: boolean }): string =>
    `${two(n)} · ${l.name} (${l.shader ? 'з шейдером' : 'без шейдера'})`;
  const liked: string[] = [];
  const noted: string[] = [];
  looks.forEach((look, i) => {
    const c = choices[look.id];
    if (c === undefined) return;
    const note = c.note.trim();
    const comment = note === '' ? [] : note.split('\n').map((s) => `     ${s}`);
    if (c.liked) liked.push(`  ✓ ${line(i + 1, look)}`, ...comment);
    else if (note !== '') noted.push(`  · ${line(i + 1, look)}`, ...comment);
  });
  const count = looks.filter((l) => choices[l.id]?.liked === true).length;
  return [
    'Вигляди Holotable — підсумок огляду',
    `Збережено: ${stamp(when)}`,
    `Подобається: ${String(count)} із ${String(looks.length)}`,
    '',
    ...(liked.length > 0 ? ['Подобається:', ...liked] : ['Галочок ще немає.']),
    ...(noted.length > 0 ? ['', 'З коментарем, але без галочки:', ...noted] : []),
    '',
  ].join('\n');
}
