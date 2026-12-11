// The story tab (F-161): the owner's own session files, on the GM's screen.
//
// The material lives in his folder beside the repository and is never copied in here
// (CLAUDE.md, the prohibitions). The server reads it for this computer only, and this
// screen shows it: a file is cut into parts at its "##" headings, the GM picks the part
// the table is in, and that choice is remembered in this browser alone — writing it
// into the event log would carry a scene's name into git.
import { useCallback, useEffect, useState, type JSX } from 'react';
import { Markdown } from './markdown.js';

export interface StoryFile { name: string; modified: number; size: number }
export interface StoryList { dir: string; files: StoryFile[]; problem: string | null }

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

export function Story(): JSX.Element {
  const [list, setList] = useState<StoryList | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [parts, setParts] = useState<StoryPart[]>([]);
  const [at, setAt] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);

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

  const here = parts[at];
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

      {list !== null && list.problem !== null && (
        <p className="refusal">{list.problem}</p>
      )}
      {trouble !== null && <p className="refusal">{trouble}</p>}

      {parts.length > 0 && (
        <>
          <div className="story-where">
            <button type="button" onClick={() => go(at - 1)} disabled={at === 0}>‹ попередня</button>
            <b>Ми тут: {here?.title ?? ''}</b>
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
            <div className="story-body">
              <h3>{here?.title ?? ''}</h3>
              <Markdown text={here?.text ?? ''} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
