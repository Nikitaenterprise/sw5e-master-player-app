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
import {
  HANDOUT_TITLE_MAX, HANDOUT_TEXT_MAX, STORY_BLOCK_TAGS, storyBlocksIn,
  type EnemyShipSize, type StoryRow, type StoryStatblock,
} from '@holotable/protocol';
import { Markdown } from './markdown.js';
import { NAMES, name as nameOf } from './characters.js';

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
  // F-188: a fence tagged `holotable` is the machine block — data, not a printout. It must
  // not go to the phones as text, and it must not even offer to: what it says is the
  // numbers of a fight the players have not seen yet.
  let machine = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (held === null && !machine) {
        const tag = line.trim().slice(3).trim().toLowerCase();
        if ((STORY_BLOCK_TAGS as readonly string[]).includes(tag)) machine = true;
        else held = [];
      } else if (machine) {
        machine = false;
      } else {
        keep();
        held = null;
      }
      continue;
    }
    if (machine) continue;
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

/**
 * What a press in the scene can do (F-188). Absent — the rows are still shown, with what
 * each one would do, and no button: the GM screen without a server behind it is the test
 * render, and the scene must read the same there.
 */
export interface SceneDo {
  /** A fight is going on: then the button adds to it instead of starting one. */
  fighting: boolean;
  /**
   * Whether the fight going on now is in space. This is here because of F-167: the station
   * card was handed `fighting` and said "a space battle is on" for a fight on the ground,
   * because the call site never asked. A ship can only come into a space fight, and the
   * server rightly refuses one on the ground — so the button must say why instead of
   * being pressed into silence.
   */
  space?: boolean;
  startCombat: (space: boolean) => void;
  addEnemies: (name: string, count: number, hp?: number, own?: StoryStatblock) => void;
  addShips: (name: string, size: EnemyShipSize, tier: number, count: number) => void;
  giveItem: (slug: string, thing: string, count: number) => void;
}

/** Who "→ Сандра" means: the party member whose name or slug the owner wrote. */
export function whoIs(said: string, party: string[]): string | null {
  const wanted = said.trim().toLowerCase();
  if (wanted === '') return null;
  const names = party.length > 0 ? party : Object.keys(NAMES);
  const exact = names.find((slug) => slug.toLowerCase() === wanted || nameOf(slug).toLowerCase() === wanted);
  if (exact !== undefined) return exact;
  // A first name is what he writes: "Сандра" for Сандра Вонг.
  const started = names.filter((slug) => nameOf(slug).toLowerCase().startsWith(wanted));
  return started.length === 1 ? (started[0] ?? null) : null;
}

/** What one row of the block says it would do, in his own words, for the button's face. */
export function rowText(row: StoryRow): string {
  const many = row.count > 1 ? ` ×${String(row.count)}` : '';
  if (row.kind === 'item') return `${row.name}${many}${row.to === undefined ? '' : ` → ${row.to}`}`;
  if (row.kind === 'ship') return `${row.name}${many} — ${row.size}, тір ${String(row.tier)}`;
  if (row.own === undefined) return `${row.name}${many} — з бестіарію`;
  const numbers = [
    row.own.ac === undefined ? null : `КБ ${String(row.own.ac)}`,
    row.own.hp === undefined ? null : `ХП ${String(row.own.hp)}`,
  ].filter((x) => x !== null).join(', ');
  return `${row.name}${many}${numbers === '' ? '' : ` — ${numbers}`}`;
}

/** What a row still lacks before it can be pressed, in words — or nothing. */
export function rowMissing(row: StoryRow, party: string[], doing?: SceneDo): string | null {
  if (row.kind === 'item') {
    return row.to !== undefined && whoIs(row.to, party) === null
      ? `«${row.to}» — такого персонажа за столом немає`
      : null;
  }
  if (row.kind === 'ship') {
    // A ground fight is on: the ships have nowhere to come into, and the server would
    // refuse them. Said here, before the press, rather than swallowed after it (F-167).
    return doing !== undefined && doing.fighting && doing.space !== true
      ? 'іде наземний бій — корабель заходить лише в космічний'
      : null;
  }
  if (doing !== undefined && doing.fighting && doing.space === true) {
    return 'іде космічний бій — істота заходить лише в наземний';
  }
  if (row.own === undefined) return null;
  const lacks = [row.own.ac === undefined ? 'КБ' : null, row.own.hp === undefined ? 'ХП' : null].filter((x) => x !== null);
  return lacks.length === 0 ? null : `впиши ${lacks.join(' і ')}`;
}

/**
 * The rows of the scene's machine block as buttons (F-188). A row the owner wrote whole is
 * one press; a row missing a number grows two small fields right here, because the number
 * is asked of the GM and never invented (F-055 does the same with rolled hit points).
 */
export function SceneDoing({ part, party = [], doing }: {
  part: StoryPart;
  party?: string[];
  doing?: SceneDo;
}): JSX.Element | null {
  const { rows, problems } = storyBlocksIn(part.text);
  const [ac, setAc] = useState<Record<string, string>>({});
  const [hp, setHp] = useState<Record<string, string>>({});
  const [did, setDid] = useState<string | null>(null);
  if (rows.length === 0 && problems.length === 0) return null;
  const press = (row: StoryRow, at: string): void => {
    if (doing === undefined) return;
    if (row.kind === 'item') {
      const slug = row.to === undefined ? null : whoIs(row.to, party);
      if (slug === null) return;
      doing.giveItem(slug, row.name, row.count);
      setDid(`${at}: ${row.name} → ${nameOf(slug)}`);
      return;
    }
    if (row.kind === 'ship') {
      if (doing.fighting && doing.space !== true) return;
      if (!doing.fighting) doing.startCombat(true);
      doing.addShips(row.name, row.size, row.tier, row.count);
      setDid(`${at}: ${row.name} у бою`);
      return;
    }
    // A creature on the ground cannot join a space fight either: the enemy would stand in
    // the order of a battle it has no place in.
    if (doing.fighting && doing.space === true) return;
    if (!doing.fighting) doing.startCombat(false);
    if (row.own === undefined) {
      doing.addEnemies(row.name, row.count);
      setDid(`${at}: ${row.name} у бою`);
      return;
    }
    const saidAc = Number(ac[at] ?? '');
    const saidHp = Number(hp[at] ?? '');
    const own: StoryStatblock = {
      ...row.own,
      ...(row.own.ac === undefined && Number.isInteger(saidAc) && saidAc > 0 ? { ac: saidAc } : {}),
      ...(row.own.hp === undefined && Number.isInteger(saidHp) && saidHp > 0 ? { hp: saidHp } : {}),
    };
    doing.addEnemies(row.name, row.count, undefined, own);
    setDid(`${at}: ${row.name} у бою`);
  };
  return (
    <div className="story-doing" aria-label="Кнопки цієї сцени">
      <h4>Із блоку сцени — {rows.length}</h4>
      {rows.map((row, i) => {
        const at = `${row.kind}${String(i)}`;
        const missing = rowMissing(row, party, doing);
        // A number he did not write is asked for here, beside the press, and only the
        // ones he left out: a whole row stays one press.
        const asks = row.kind === 'enemy' && row.own !== undefined
          && (row.own.ac === undefined || row.own.hp === undefined);
        // A reason the fields cannot mend — the wrong kind of fight, a name nobody at the
        // table answers to — blocks the press outright; a missing number only waits for it.
        const blocked = rowMissing(row, party, doing === undefined ? undefined : { ...doing });
        const stuck = blocked !== null && !(asks && blocked.startsWith('впиши'));
        const ready = !stuck && (!asks
          || ((row.own?.ac !== undefined || /^\d{1,2}$/.test(ac[at] ?? ''))
            && (row.own?.hp !== undefined || /^\d{1,4}$/.test(hp[at] ?? ''))));
        return (
          <div className="story-do-one" key={at}>
            <b>{rowText(row)}</b>
            {asks && (
              <span className="story-do-ask">
                {row.own?.ac === undefined && (
                  <label>
                    <span>КБ</span>
                    <input
                      type="number" min={1} max={40} value={ac[at] ?? ''}
                      onChange={(e) => setAc({ ...ac, [at]: e.target.value })}
                      aria-label={`КБ для ${row.name}`}
                    />
                  </label>
                )}
                {row.own?.hp === undefined && (
                  <label>
                    <span>ХП</span>
                    <input
                      type="number" min={1} value={hp[at] ?? ''}
                      onChange={(e) => setHp({ ...hp, [at]: e.target.value })}
                      aria-label={`ХП для ${row.name}`}
                    />
                  </label>
                )}
              </span>
            )}
            {doing !== undefined && (
              <button type="button" className="story-do-go" disabled={!ready} onClick={() => press(row, at)}>
                {row.kind === 'item'
                  ? 'Видати'
                  : doing.fighting ? 'Додати в бій' : row.kind === 'ship' ? 'Почати космічний бій' : 'Почати бій'}
              </button>
            )}
            {stuck && <small className="refusal">{missing}</small>}
            {!stuck && asks && !ready && <small className="hint">{missing ?? 'впиши числа'}</small>}
            {did !== null && did.startsWith(`${at}:`) && (
              <small className="story-handed">{did.slice(at.length + 2)}</small>
            )}
          </div>
        );
      })}
      {problems.map((problem) => <small key={problem} className="refusal">{problem}</small>)}
    </div>
  );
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
export function StoryScene({ part, pictures = [], party = [], to = [], changeTo, send, show, handed = null, onHanded, onTap, doing }: {
  part: StoryPart;
  pictures?: StoryFile[];
  /** The party, by slug: the chips that say who gets it (F-169). */
  party?: string[];
  /** Who gets it: empty means the whole party, as the handouts desk reads it (F-163). */
  to?: string[];
  changeTo?: ((to: string[]) => void) | undefined;
  send?: Sender | undefined;
  /** Throws the item on the television — only when the GM asks for it. */
  show?: ((item: SceneHandout) => void) | undefined;
  handed?: Handed | null;
  onHanded?: ((handed: Handed) => void) | undefined;
  onTap?: (e: ReactMouseEvent<HTMLDivElement>) => void;
  /** What the scene's own buttons do (F-188). */
  doing?: SceneDo | undefined;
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
        {/* The scene's own buttons come first: a fight starts before a handout goes. */}
        <SceneDoing part={part} party={party} {...(doing === undefined ? {} : { doing })} />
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
  show?: ((item: SceneHandout) => void) | undefined;
  send?: Sender | undefined;
  to?: string[];
  handed?: Handed | null;
  onHanded?: ((handed: Handed) => void) | undefined;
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

export function Story({ party = [], send, doing }: {
  /** The party, by slug: who a handout can be sent to (F-163). */
  party?: string[];
  send?: Sender;
  /** What the scene's buttons do (F-188): start the fight, add the ships, give the thing. */
  doing?: SceneDo;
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
              {...(doing === undefined ? {} : { doing })}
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
