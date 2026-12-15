// The story tab (F-161): the owner's own session files, on the GM's screen.
//
// The material lives in his folder beside the repository and is never copied in here
// (CLAUDE.md, the prohibitions). The server reads it for this computer only, and this
// screen shows it: a file is cut into parts at its "##" headings, the GM picks the part
// the table is in, and that choice is remembered in this browser alone — writing it
// into the event log would carry a scene's name into git.
//
// F-168: the handouts of the part the table stands on are shown BESIDE that part, and a
// press hands one over without throwing anything over the scene. The log of the first
// real game counted 37 handouts in one evening, every one of them a trip to the top of
// the page and back; the scene text now stays where the GM is reading it.
//
// F-169 finishes that road: who gets it is chosen in the same panel as the button and
// kept between handouts, every picture of the folder sends in one press too, and the
// television closes with a key. One move and one press for a handout to the whole party.
import { useCallback, useEffect, useState, type JSX, type MouseEvent as ReactMouseEvent } from 'react';
import { HANDOUT_TITLE_MAX, HANDOUT_TEXT_MAX } from '@holotable/protocol';
import { Markdown } from './markdown.js';
import { name as nameOf } from './characters.js';

export interface StoryFile { name: string; modified: number; size: number }
export interface StoryList { dir: string; files: StoryFile[]; pictures: StoryFile[]; problem: string | null }

/** What is thrown on the television right now: a handout's text, or a picture. */
type Big =
  | { kind: 'text'; title: string; value: string }
  | { kind: 'picture'; title: string; value: string; path: string };

/** The name a picture is shown under: its file name, without folder and extension. */
export function pictureTitle(path: string): string {
  const last = path.slice(path.lastIndexOf('/') + 1);
  return last.replace(/\.[a-z0-9]+$/i, '');
}

const pictureUrl = (name: string): string => `/api/story/picture?name=${encodeURIComponent(name)}`;

/** One part of a file: everything under one "##" heading. */
export interface StoryPart { title: string; text: string }

/**
 * Cuts the text at its level-two headings. What stands before the first one is a part
 * of its own, because a file usually opens with a title and a word about the session.
 */
export function storyParts(text: string): StoryPart[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const parts: StoryPart[] = [];
  let title = 'Початок';
  let held: string[] = [];
  const keep = (): void => {
    if (held.some((l) => l.trim() !== '')) parts.push({ title, text: held.join('\n').trim() });
  };
  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading !== null && !line.startsWith('###')) {
      keep();
      title = heading[1] ?? 'Без назви';
      held = [];
      continue;
    }
    held.push(line);
  }
  keep();
  return parts;
}

/** Where the GM left the table last time, per file. Local to this browser on purpose. */
const WHERE = 'holotable-story-where';

function whereOf(name: string): number {
  try {
    const all = JSON.parse(localStorage.getItem(WHERE) ?? '{}') as Record<string, number>;
    return typeof all[name] === 'number' ? all[name] : 0;
  } catch {
    return 0;
  }
}

function rememberWhere(name: string, at: number): void {
  try {
    const all = JSON.parse(localStorage.getItem(WHERE) ?? '{}') as Record<string, number>;
    localStorage.setItem(WHERE, JSON.stringify({ ...all, [name]: at }));
  } catch {
    // A browser with no storage still shows the story; it just forgets the place.
  }
}

const day = (ms: number): string => new Date(ms).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });

/** Cuts a title to what a handout may carry, so a long heading still sends. */
export function handoutTitle(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length <= HANDOUT_TITLE_MAX ? one : `${one.slice(0, HANDOUT_TITLE_MAX - 1).trimEnd()}…`;
}

/** Hands a printout or a picture to the phones; the same call the handouts desk makes. */
export type Sender = (title: string, text: string, to: string[], extra?: { mono?: boolean; picture?: string }) => void;

/**
 * One thing the part at hand can give out: a printout standing in its own text, or a
 * picture of the folder that this part lays claim to. `why` says what tied it here, so
 * the GM can see at a glance how much to trust the tie before he presses.
 */
export type SceneHandout =
  | { key: string; kind: 'text'; title: string; value: string; why: string }
  | { key: string; kind: 'picture'; title: string; path: string; why: string };

/** Lowercase, with underscores and runs of spaces as one space: for matching names. */
const plain = (s: string): string => s.toLowerCase().replace(/[_\s]+/g, ' ').trim();

/** The shortest name allowed to match, so a picture called "1" cannot claim every part. */
const NAME_MIN = 3;

/**
 * The printouts of one part: its fenced blocks. They need no tying — they stand inside
 * the part's own text, which is where the owner writes a journal, a plan or a scheme.
 * The name is the nearest "###" heading above the block, and the part's own name when
 * there is none. An unclosed fence still gives its block, as the renderer does.
 */
export function printoutsOf(part: StoryPart): SceneHandout[] {
  const lines = part.text.replace(/\r\n/g, '\n').split('\n');
  const out: SceneHandout[] = [];
  let title = part.title;
  let held: string[] | null = null;
  const keep = (): void => {
    const value = (held ?? []).join('\n');
    if (value.trim() !== '') out.push({ key: `pre${out.length}`, kind: 'text', title, value, why: 'у тексті частини' });
  };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (held === null) held = [];
      else {
        keep();
        held = null;
      }
      continue;
    }
    if (held !== null) {
      held.push(line);
      continue;
    }
    const heading = /^#{3,6}\s+(.+?)\s*$/.exec(line.trim());
    if (heading !== null) title = heading[1] ?? part.title;
  }
  if (held !== null) keep();
  return out;
}

/**
 * The pictures tied to one part. Two ties, and both are the owner's to make without
 * learning anything new:
 *
 * 1. the part NAMES the picture — its file name stands in the text, as a plain word or
 *    inside a Markdown link; this is the tie he controls exactly;
 * 2. the picture lies in a FOLDER named after the part.
 *
 * A guess by number is deliberately not made: his pictures are numbered in the order
 * they are handed out, not by scene, so "04" belonging to scene 4 would be a confident
 * wrong answer — and a wrong picture one press away is worse than no tie at all.
 * Everything untied stays reachable in the list under the scene.
 */
export function picturesOfPart(part: StoryPart, pictures: StoryFile[]): SceneHandout[] {
  const text = plain(part.text);
  const title = plain(part.title);
  const out: SceneHandout[] = [];
  for (const picture of pictures) {
    const shown = pictureTitle(picture.name);
    const named = [plain(shown), plain(picture.name)]
      .some((what) => what.length >= NAME_MIN && text.includes(what));
    const folders = picture.name.split('/').slice(0, -1).map(plain).filter((f) => f.length >= NAME_MIN);
    const foldered = title.length >= NAME_MIN && folders.some((f) => title.includes(f) || f.includes(title));
    if (named || foldered) {
      out.push({
        key: picture.name,
        kind: 'picture',
        title: shown,
        path: picture.name,
        why: named ? 'названа в тексті' : 'з теки частини',
      });
    }
  }
  return out;
}

/** Everything the part can hand out, printouts first: they are inside its own text. */
export function handoutsOfPart(part: StoryPart, pictures: StoryFile[]): SceneHandout[] {
  return [...printoutsOf(part), ...picturesOfPart(part, pictures)];
}

/** A printout longer than a handout may carry: the press is refused, with the count. */
export const tooLong = (item: SceneHandout): boolean => item.kind === 'text' && item.value.length > HANDOUT_TEXT_MAX;

/**
 * What one press of the send button does: the item goes to the phones, and this says
 * what happened. It has no way to put anything over the scene, the point of F-168.
 */
export function handOver(item: SceneHandout, to: string[], send: Sender): string {
  const title = handoutTitle(item.title === '' ? 'Роздаток' : item.title);
  if (item.kind === 'picture') send(title, '', to, { picture: item.path });
  else send(title, item.value, to, { mono: true });
  return to.length === 0 ? 'Надіслано всім' : `Надіслано: ${to.map(nameOf).join(', ')}`;
}

/**
 * Who gets the next handout, after a name is pressed (F-169). An empty list is the whole
 * party, which is how the handouts desk reads it (F-163) and how most of an evening goes.
 */
export function toAfterToggle(to: string[], slug: string): string[] {
  return to.includes(slug) ? to.filter((x) => x !== slug) : [...to, slug];
}

/** The key that takes the television down. "Esc" is what older browsers still send. */
export const closesBig = (key: string): boolean => key === 'Escape' || key === 'Esc';

/** A chip's name: the first word is enough at this table and fits beside the button. */
const shortName = (slug: string): string => nameOf(slug).split(' ')[0] ?? nameOf(slug);

/**
 * Who the handouts go to, as chips in the panel itself (F-169). It was a row of
 * checkboxes pinned to the bottom of the full-screen layer, a whole screen away from the
 * button that sends — and it had to be ticked again for every handout.
 */
export function ToChoice({ party, to, change }: {
  party: string[];
  to: string[];
  change: (to: string[]) => void;
}): JSX.Element {
  return (
    <div className="story-to" role="group" aria-label="Кому йде роздаток">
      <span>Кому</span>
      <button
        type="button"
        className={to.length === 0 ? 'on' : undefined}
        aria-pressed={to.length === 0}
        onClick={() => change([])}
      >
        усім
      </button>
      {party.map((slug) => (
        <button
          key={slug}
          type="button"
          className={to.includes(slug) ? 'on' : undefined}
          aria-pressed={to.includes(slug)}
          onClick={() => change(toAfterToggle(to, slug))}
        >
          {shortName(slug)}
        </button>
      ))}
    </div>
  );
}

/**
 * The first line of a printout, so a row says which journal it is without opening it.
 * Cut here rather than by CSS: the paper guard in F-030 reads the tail of the stylesheet
 * and rightly refuses "overflow: hidden" there, and a clipped sheet is a worse bug than
 * a shorter peek.
 */
const peek = (value: string): string => {
  const first = value.split('\n').find((l) => l.trim() !== '') ?? '';
  return first.length <= 32 ? first : `${first.slice(0, 31)}…`;
};

/** What the GM pressed last, and what came of it, shown beside that very row. */
export interface Handed { at: string; text: string }

/**
 * The part the table stands on: its text, and its own handouts beside it. Both are grid
 * children of `.story-two`, so the scene never leaves the screen while a handout goes.
 */
export function StoryScene({ part, pictures = [], party = [], to = [], changeTo, send, show, handed = null, onHanded, onTap }: {
  part: StoryPart;
  pictures?: StoryFile[];
  /** The party, by slug: the chips that say who gets it (F-169). */
  party?: string[];
  /** Who gets it: empty means the whole party, as the handouts desk reads it (F-163). */
  to?: string[];
  changeTo?: (to: string[]) => void;
  send?: Sender;
  /** Throws the item on the television — only when the GM asks for it. */
  show?: (item: SceneHandout) => void;
  handed?: Handed | null;
  onHanded?: (handed: Handed) => void;
  onTap?: (e: ReactMouseEvent<HTMLDivElement>) => void;
}): JSX.Element {
  const mine = handoutsOfPart(part, pictures);
  const taken = new Set(mine.map((item) => item.key));
  const rest = pictures.filter((p) => !taken.has(p.name));
  return (
    <>
      <div className="story-body" onClick={onTap}>
        <h3>{part.title}</h3>
        <Markdown text={part.text} />
      </div>
      <aside className="story-near" aria-label="Роздатки цієї частини">
        <h4>Роздатки цієї частини — {mine.length}</h4>
        {send !== undefined && changeTo !== undefined && party.length > 0 && (
          <ToChoice party={party} to={to} change={changeTo} />
        )}
        {mine.length === 0 && (
          <p className="hint">
            Напиши назву картинки в тексті частини — і вона стане тут. Текст у трьох лапках
            стає роздатком сам.
          </p>
        )}
        {mine.map((item) => (
          <div className="story-one" key={item.key}>
            {item.kind === 'picture' && <img src={pictureUrl(item.path)} alt={item.title} loading="lazy" />}
            <b>{item.title}</b>
            {item.kind === 'text' && <span className="story-one-peek">{peek(item.value)}</span>}
            <small className="story-one-why">{item.why}</small>
            <div className="story-one-do">
              {send !== undefined && (
                <button
                  type="button"
                  className="story-send"
                  disabled={tooLong(item)}
                  onClick={() => onHanded?.({ at: item.key, text: handOver(item, to, send) })}
                >
                  На телефони
                </button>
              )}
              {show !== undefined && (
                <button type="button" className="story-show" onClick={() => show(item)}>На екран</button>
              )}
            </div>
            {handed !== null && handed.at === item.key && <small className="story-handed">{handed.text}</small>}
            {item.kind === 'text' && tooLong(item) && (
              <small className="refusal">задовге для роздатки — {item.value.length} знаків із {HANDOUT_TEXT_MAX}</small>
            )}
          </div>
        ))}
        {send !== undefined && changeTo === undefined && (
          <small className="story-near-to">Кому: {to.length === 0 ? 'усім' : to.map(nameOf).join(', ')}</small>
        )}
        {rest.length > 0 && (
          <Pictures
            pictures={rest}
            show={show}
            send={send}
            to={to}
            handed={handed}
            onHanded={onHanded}
            summary={`Решта картинок — ${rest.length}`}
          />
        )}
      </aside>
    </>
  );
}

/**
 * The rest of the folder's pictures. A press on the picture throws it on the television,
 * a press on the button hands it to the phones — one press either way (F-169), without
 * the trip through the full-screen layer that F-168 took out of the part's own handouts.
 */
function Pictures({ pictures, show, send, to = [], handed = null, onHanded, summary }: {
  pictures: StoryFile[];
  show?: (item: SceneHandout) => void;
  send?: Sender;
  to?: string[];
  handed?: Handed | null;
  onHanded?: (handed: Handed) => void;
  summary: string;
}): JSX.Element {
  const asHandout = (p: StoryFile): SceneHandout =>
    ({ key: p.name, kind: 'picture', title: pictureTitle(p.name), path: p.name, why: 'з теки' });
  return (
    <details className="story-pics">
      <summary>{summary}</summary>
      <div className="story-thumbs">
        {pictures.map((p) => (
          <div className="story-thumb" key={p.name}>
            <button
              type="button"
              className="story-thumb-show"
              title={p.name}
              onClick={() => show?.(asHandout(p))}
            >
              <img src={pictureUrl(p.name)} alt={pictureTitle(p.name)} loading="lazy" />
              <span>{pictureTitle(p.name)}</span>
            </button>
            {send !== undefined && (
              <button
                type="button"
                className="story-send"
                onClick={() => onHanded?.({ at: p.name, text: handOver(asHandout(p), to, send) })}
              >
                На телефони
              </button>
            )}
            {handed !== null && handed.at === p.name && <small className="story-handed">{handed.text}</small>}
          </div>
        ))}
      </div>
    </details>
  );
}

export function Story({ party = [], send }: {
  /** The party, by slug: who a handout can be sent to (F-163). */
  party?: string[];
  send?: Sender;
  // No `= {}` default here on purpose: it makes the props an optional ARGUMENT, and then
  // createElement(Story, { party }) matches the overload that takes no props at all and
  // the typecheck fails. Both fields stay optional, so createElement(Story) still works.
}): JSX.Element {
  const [list, setList] = useState<StoryList | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [parts, setParts] = useState<StoryPart[]>([]);
  const [at, setAt] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [big, setBig] = useState<Big | null>(null);
  const [to, setTo] = useState<string[]>([]);
  const [handed, setHanded] = useState<Handed | null>(null);

  const open = useCallback(async (file: string): Promise<void> => {
    setName(file);
    setTrouble(null);
    try {
      const answer = await fetch(`/api/story/file?name=${encodeURIComponent(file)}`);
      const got = (await answer.json()) as { text?: string; error?: string };
      if (typeof got.text !== 'string') {
        setParts([]);
        setTrouble(got.error ?? 'файл не прочитався');
        return;
      }
      const cut = storyParts(got.text);
      setParts(cut);
      setAt(Math.min(whereOf(file), Math.max(cut.length - 1, 0)));
    } catch {
      setParts([]);
      setTrouble('сервер не відповів');
    }
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const answer = await fetch('/api/story');
      const got = (await answer.json()) as StoryList;
      setList(got);
      const first = got.files[0];
      if (first !== undefined) void open(first.name);
    } catch {
      setTrouble('сервер не відповів');
    }
  }, [open]);

  useEffect(() => { void load(); }, [load]);

  const go = (to: number): void => {
    const safe = Math.max(0, Math.min(to, parts.length - 1));
    setAt(safe);
    if (name !== null) rememberWhere(name, safe);
  };

  // Escape closes the television, the same key the standalone screen uses.
  useEffect(() => {
    if (big === null) return undefined;
    const off = (e: KeyboardEvent): void => { if (closesBig(e.key)) setBig(null); };
    window.addEventListener('keydown', off);
    return () => window.removeEventListener('keydown', off);
  }, [big]);

  /** Throws one of the part's handouts on the television, on the GM's own ask. */
  const throwBig = (item: SceneHandout): void => {
    setHanded(null);
    setBig(item.kind === 'picture'
      ? { kind: 'picture', title: item.title, value: pictureUrl(item.path), path: item.path }
      : { kind: 'text', title: item.title, value: item.value });
  };

  /**
   * A handout inside the text is a fenced block, and the GM shows it by tapping it.
   * Catching the tap on the whole body means every block works, now and in any file
   * the owner writes later.
   */
  const tapped = (e: ReactMouseEvent<HTMLDivElement>): void => {
    const block = (e.target as HTMLElement).closest('pre');
    if (block !== null) {
      setHanded(null);
      setBig({ kind: 'text', title: here?.title ?? '', value: block.textContent ?? '' });
    }
  };

  const here = parts[at];
  const pictures = list?.pictures ?? [];
  return (
    <div className="story">
      <h2>Сюжет</h2>
      <div className="story-files">
        {(list?.files ?? []).map((f) => (
          <button
            key={f.name}
            type="button"
            className={f.name === name ? 'on' : undefined}
            aria-current={f.name === name ? 'page' : undefined}
            onClick={() => void open(f.name)}
          >
            {f.name.replace(/\.(md|txt)$/i, '')} <small>{day(f.modified)}</small>
          </button>
        ))}
        <button type="button" className="quiet" onClick={() => void load()}>Оновити</button>
      </div>

      {/* With a part open the pictures stand beside it (F-168); with no text file in the
          folder at all they would be unreachable, so then the old list stays. */}
      {parts.length === 0 && pictures.length > 0 && (
        <Pictures
          pictures={pictures}
          show={throwBig}
          send={send}
          to={to}
          handed={handed}
          onHanded={setHanded}
          summary={`Картинки — ${pictures.length}`}
        />
      )}

      {list !== null && list.problem !== null && (
        <p className="refusal">{list.problem}</p>
      )}
      {trouble !== null && <p className="refusal">{trouble}</p>}

      {parts.length > 0 && here !== undefined && (
        <>
          <div className="story-where">
            <button type="button" onClick={() => go(at - 1)} disabled={at === 0}>‹ попередня</button>
            <b>Ми тут: {here.title}</b>
            <button type="button" onClick={() => go(at + 1)} disabled={at >= parts.length - 1}>наступна ›</button>
            <small>{at + 1} з {parts.length}</small>
          </div>
          <div className="story-two">
            <nav className="story-rail" aria-label="Частини сюжету">
              {parts.map((p, i) => (
                <button
                  key={p.title + String(i)}
                  type="button"
                  className={i === at ? 'on' : undefined}
                  onClick={() => go(i)}
                >
                  {p.title}
                </button>
              ))}
            </nav>
            <StoryScene
              part={here}
              pictures={pictures}
              party={party}
              to={to}
              changeTo={setTo}
              send={send}
              show={throwBig}
              handed={handed}
              onHanded={setHanded}
              onTap={tapped}
            />
          </div>
        </>
      )}
      {big !== null && (
        <div className="story-big" role="dialog" aria-label={big.title} onClick={() => setBig(null)}>
          {big.kind === 'picture'
            ? <img src={big.value} alt={big.title} />
            : <pre>{big.value}</pre>}
          {send !== undefined && (
            <div className="story-hand" onClick={(e) => e.stopPropagation()}>
              {/* The same chips as in the panel (F-169), so the choice is one thing in
                  two places and carries over between handouts. */}
              <ToChoice party={party} to={to} change={setTo} />
              <button
                type="button"
                className="story-send"
                disabled={big.kind === 'text' && big.value.length > HANDOUT_TEXT_MAX}
                onClick={() => {
                  const item: SceneHandout = big.kind === 'picture'
                    ? { key: 'big', kind: 'picture', title: big.title, path: big.path, why: 'на весь екран' }
                    : { key: 'big', kind: 'text', title: big.title, value: big.value, why: 'на весь екран' };
                  setHanded({ at: 'big', text: handOver(item, to, send) });
                }}
              >
                На телефони
              </button>
              {handed !== null && handed.at === 'big' && <small className="story-handed">{handed.text}</small>}
              {big.kind === 'text' && big.value.length > HANDOUT_TEXT_MAX && (
                <small className="refusal">задовге для роздатки — {big.value.length} знаків із {HANDOUT_TEXT_MAX}</small>
              )}
            </div>
          )}
          <button type="button" className="story-close" onClick={() => setBig(null)}>Закрити (Esc)</button>
        </div>
      )}
    </div>
  );
}
