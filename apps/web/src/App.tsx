import { useContext, useEffect, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { LevelCallEnded, SessionBundle, StorySource, StoryStatblock, CharacterProfile, ChoiceGap, RawChoice, RawNote, TurnAction, Handout, RestedMessage, CharacterState, CombatState, CompanionSummary, FeatureEffectSummary, HolotableEffect, HomebrewItem, FightSummary, Fighter, GameEvent, LastAttack, SceneNote, SceneUndo, SessionClosed, SheetSummary, SlotRow, StateValue, ThrownItem, WhoCounts } from '@holotable/protocol';
import {
  connect,
  roleFromUrl,
  withQueued,
  queuedFields,
  baseFor,
  EMPTY,
  type Snapshot,
  type Controls,
} from './connection.js';
import { name, LABELS } from './characters.js';
import { spendHitDie, rollHint } from './hitDice.js';
import { explanationText } from './explain.js';
import { LookToggles, nebulaStyle } from './Look.js';
import {
  type AmmoRow, type EncounterProposal, type EnemyShipSize, type InventoryRow, ABILITY_UK, ammoOf, emptyTurn, poolLeft, spendFor, turnKey, creditsOf, alignmentTier, alignmentWords, ALIGNMENT_LIMIT, shipInitiative, usedOf, showTerm, termUrl, effectText, effectTargetText, untilText, itemsLeft, sceneEffects, weaponTarget, EFFECT_TARGETS, ENEMY_EFFECT_TARGETS, UNTIL_TEXT, exhaustionEffects, turnsUntil, initiativeOf, deathSavesOf, DEATH_SAVES_LIMIT, skipsTurn, nextTurn, inventoryOf, itemKey, checkInitiativeRoll, checkDeclaredTotal, whoCounts, INITIATIVE_DIE, ruleUrl, HELP_RULE, HELP_BRIEF_KEY, usesLeft, spendFeature, wornNow, setWorn, wornWhere, CHAT_GM, storyEnemySlug, type LimitedFeature, type TermMode } from '@holotable/protocol';
import { BriefContext, ExhaustionContext, TermContext, TermLink, thingName, useBrief, useBriefs, useTerm, readMode, saveMode, MODE_LABELS, type Term } from './terms.js';
import { NpcCards, NpcDesk } from './Npcs.js';
import { WeatherBar } from './Weather.js';
import { GlossaryEditor } from './GlossaryEditor.js';
import { ItemsEditor } from './ItemsEditor.js';
import { HandoutDesk, Handouts } from './Handouts.js';
import { Chat } from './Chat.js';
import { ShipPanel, ShipStrip, SpaceFight, StationTurn, SIZE_UK } from './Ship.js';
import { MyStation } from './RoleCards.js';
import { ChoiceGaps, NextLevels, PhoneQuestions } from './Levels.js';
import { WeaponPartsLine } from './Parts.js';
import { CompanionLevelPage, LevelCallDesk, LevelUpPage, PhoneLevelOver, PhoneLevelUp } from './LevelUp.js';
import { RankPage, ShipLevelLinks, TierPage } from './ShipLevels.js';
import { ShipPrintLinks } from './ShipSheet.js';
import { saveChosen } from './Choose.js';
import { Catalog } from './Catalog.js';
import { Story } from './Story.js';
import { GiveItem } from './GiveItem.js';
import {
  collapse, valueText, authorText, subjectText, undoOf, undoNote, whenText, isMismatch, type FeedRow,
} from './feed.js';

/**
 * The party is here and this character is not (F-194): the sheet could not be read, or the
 * address is old. It used to say "waiting for the server" for ever, and nobody was coming.
 */
export function NotAtTheTable(): JSX.Element {
  return (
    <>
      <p className="refusal">Твого листа зараз немає за столом. Скажи майстрові: у нього на екрані написано чому.</p>
      <p className="hint"><a href="/?choose">Вибрати іншого персонажа</a></p>
    </>
  );
}

/** Files the server could not read (F-194): whose they are, what is wrong, what to do. */
export function SheetProblems({ problems }: { problems: string[] }): JSX.Element | null {
  if (problems.length === 0) return null;
  return (
    <div className="refusal sheet-problems">
      <b>Не всі листи прочитались. Решта грає як звичайно.</b>
      <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <small>Поклади на місце зламаного файла справний — свіжий експорт зі sw5e.com — і перезапусти застосунок. Записане за столом не загубилось.</small>
    </div>
  );
}

export function App(): JSX.Element {
  const { role, character } = roleFromUrl(location.search);
  const [snapshot, onChange] = useState<Snapshot>(EMPTY);
  const controls = useRef<Controls | null>(null);

  // The phone remembers whose sheet it opened, so the bare address leads here next time (F-094).
  useEffect(() => {
    if (role === 'player' && character !== undefined) saveChosen(character);
  }, [role, character]);

  useEffect(() => {
    const k = connect(role, character, onChange);
    controls.current = k;
    // The four-screen demo cuts a panel's wifi through a message from the parent page.
    const listen = (ev: MessageEvent): void => {
      if (ev.origin !== location.origin) return;
      const data = ev.data as { holotable?: unknown; cut?: unknown } | null;
      if (data?.holotable === 'wifi' && typeof data.cut === 'boolean') k.setCut(data.cut);
    };
    window.addEventListener('message', listen);
    return () => {
      window.removeEventListener('message', listen);
      k.disconnect();
    };
  }, [role, character]);

  const gm = role === 'gm';
  const view = gm ? new URLSearchParams(location.search).get('view') : null;
  // The item editor (F-068) is one more GM view; everything below that is not the master
  // screen treats it like the glossary.
  const editingItems = view === 'items';
  const editingGlossary = view === 'glossary' || editingItems;
  // Raising a level (F-136): one more GM page, for one character.
  const levelingUp = view === 'level' ? new URLSearchParams(location.search).get('who') : null;
  // The ship's tier and a crew member's rank (F-140): two more GM pages.
  const raising = view === 'tier' || view === 'rank' ? new URLSearchParams(location.search).get('who') : null;
  const header = raising !== null ? (view === 'tier' ? 'Підняти тір' : 'Підняти ранг') : levelingUp !== null ? 'Підняти рівень' : editingItems ? 'Хомбрю-предмети' : editingGlossary ? 'Глосарій' : gm ? 'Екран майстра' : name(character);
  const [mode, setMode] = useState<TermMode>(readMode);
  const term: Term = (kind, english) => showTerm(snapshot.glossary, mode, kind, english);
  // The book's conditions for the GM's pickers (F-056): the GM alone gets the glossary
  // index, and the phone is sent the short list of its own (F-175).
  const conditionChoices = snapshot.glossaryIndex.length > 0
    ? conditionsOf(snapshot.glossaryIndex)
    : snapshot.conditionNames;

  return (
    <TermContext.Provider value={term}>
    <BriefContext.Provider value={snapshot.briefs}>
    <ExhaustionContext.Provider value={snapshot.exhaustionLevels}>
    <main className={gm ? 'gm' : 'player'}>
      <header>
        <h1>{header}</h1>
        <Indicator snapshot={snapshot} />
        <ModeSwitch
          mode={mode}
          change={(m) => {
            setMode(m);
            saveMode(m);
          }}
        />
        <LookToggles />
      </header>

      {snapshot.demo && <DemoBanner />}

      {snapshot.refusal !== null && <p className="refusal">{snapshot.refusal}</p>}
      {gm && <SheetProblems problems={snapshot.sheetProblems} />}
      {gm && snapshot.hotProblem !== null && (
        <p className="refusal hot-problem">Оновлення не вдалось — гра йде на попередній збірці. {snapshot.hotProblem}</p>
      )}

      {gm && (editingGlossary || editingItems) && (
        <nav className="views">
          {editingGlossary || editingItems ? (
            <a href="/?as=gm">← до екрана майстра</a>
          ) : (
            <>
              <a href="/?as=gm&view=glossary">Глосарій термінів →</a>
              <a href="/?as=gm&view=items">Предмети →</a>
            </>
          )}
          <a href="/?as=ref" target="_blank" rel="noreferrer">Довідник →</a>
          {Object.keys(snapshot.ships).length > 0 && (
            <a href="/?as=ship" target="_blank" rel="noreferrer">Лист корабля →</a>
          )}
        </nav>
      )}

      {raising !== null && view === 'tier' ? (
        <TierPage who={raising} tier={snapshot.ships[raising]?.summary.tier} write={(choice) => controls.current?.writeChoice(raising, choice)} />
      ) : raising !== null ? (
        <RankPage who={raising} name={name(raising)} write={(choice) => controls.current?.writeChoice(raising, choice)} />
      ) : levelingUp !== null && new URLSearchParams(location.search).get('companion') === '1' ? (
        <CompanionLevelPage
          who={levelingUp}
          write={(choice) => controls.current?.writeChoice(levelingUp, choice)}
          {...(snapshot.companions[levelingUp]?.level === undefined ? {} : { done: snapshot.companions[levelingUp]?.level as number })}
        />
      ) : levelingUp !== null ? (
        <LevelUpPage
          who={levelingUp}
          name={name(levelingUp)}
          sheet={snapshot.sheets[levelingUp]}
          term={term}
          write={(choice) => controls.current?.writeChoice(levelingUp, choice)}
          {...(() => {
            const mine = Object.values(snapshot.companions).find((c) => c.owner === levelingUp);
            return mine === undefined ? {} : { companion: mine };
          })()}
        />
      ) : gm && !editingGlossary && !editingItems ? (
        <GmScreen snapshot={snapshot} controls={controls} conditionChoices={conditionChoices} {...tabFromUrl(GM_TABS.map(([id]) => id))} />
      ) : editingItems ? (
        <ItemsEditor
          items={snapshot.homebrewFile}
          candidates={snapshot.homebrewCandidates}
          problems={snapshot.homebrewProblems}
          save={(itemName, def) => controls.current?.setHomebrewItem(itemName, def)}
          demo={snapshot.demo}
        />
      ) : editingGlossary ? (
        <GlossaryEditor
          rows={snapshot.glossaryIndex}
          glossary={snapshot.glossary}
          save={(key, value) => controls.current?.setTerm(key, value)}
          demo={snapshot.demo}
          found={snapshot.glossaryFound}
          searchAll={(q) => controls.current?.searchTerms(q)}
        />
      ) : (
        <PlayerSheet character={character} snapshot={snapshot} controls={controls} />
      )}

      {gm && (
      <footer>
        Фаза 4 · F-064. Кубик кидає гравець і сам додає свої модифікатори (ADR 0007); застосунок рахує своє число для звірки й показує майстрові обидва. Наведи на число — побачиш, з чого воно складається; ✎ — ручна правка. Терміни — з глосарію state/i18n/uk/terms.json. Числа на карточках рахує рушій при старті сервера, на диску
        їх немає (ADR 0003). Відкат — не стирання: це така сама зміна, дописана
        в журнал (ADR 0002).
      </footer>
      )}
    </main>
    </ExhaustionContext.Provider>
    </BriefContext.Provider>
    </TermContext.Provider>
  );
}

/**
 * "Throw away" (F-160), asked twice: the first press asks "sure?", the second throws one
 * away. A thing gone by a slip of the finger is a thing the GM has to give back.
 */
export function DropButton({ name: thing, drop }: { name: string; drop: () => void }): JSX.Element {
  const [sure, setSure] = useState(false);
  // A phone does not move focus on a tap, so "sure?" would wait for the next touch; it
  // takes itself back after a few seconds instead.
  useEffect(() => {
    if (!sure) return undefined;
    const back = setTimeout(() => setSure(false), DROP_ASK_MS);
    return () => clearTimeout(back);
  }, [sure]);
  return sure ? (
    <button type="button" className="drop sure" onClick={() => { drop(); setSure(false); }} onBlur={() => setSure(false)}>
      точно викинути?
    </button>
  ) : (
    <button type="button" className="drop" aria-label={`Викинути ${thing}`} onClick={() => setSure(true)}>викинути</button>
  );
}

/** How long "sure?" waits for the second press (F-160). */
export const DROP_ASK_MS = 4000;

/** A "thing → how many" map from the state, or an empty one. */
function countMap(value: StateValue | undefined): Record<string, number> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, number>) : {};
}

/** Homebrew items with what the GM added counted in (F-104), so "left" is right. */
function withAdded(items: HomebrewItem[], state: CharacterState): HomebrewItem[] {
  const added = state.holotableItemsAdded;
  if (typeof added !== 'object' || added === null || Array.isArray(added)) return items;
  return items.map((item) => {
    const more = Object.entries(added as Record<string, number>).reduce((sum, [k, v]) => sum + (itemKey(k) === itemKey(item.name) ? v : 0), 0);
    return more === 0 ? item : { ...item, quantity: item.quantity + more };
  });
}

/**
 * What is worn and held, slot by slot (F-148). Only slots that hold something are
 * shown: an empty list means nothing on this sheet says where it goes. Two things in
 * one slot are marked rather than sorted out — the table decides which hand it is in.
 */
function Worn({ slots }: { slots: SlotRow[] }): JSX.Element | null {
  if (slots.length === 0) return null;
  return (
    <ul className="worn">
      {slots.map((row) => (
        <li key={row.slot} className={row.conflict ? 'worn-clash' : ''}>
          <span className="worn-slot">{row.uk}</span>
          <span className="worn-items">{row.items.join(', ')}</span>
          {row.conflict && <small> — зайнято двома, вирішіть за столом</small>}
        </li>
      ))}
    </ul>
  );
}

/**
 * The GM's inventory desk (F-104): every character's things, one more, one less, and a
 * new thing by name. What is added or taken away is a line in the log; the sheet from
 * sw5e.com is not touched (ADR 0001, 0002).
 */
export function InventoryDesk({
  party,
  sheets,
  characters,
  homebrew,
  change,
  openGive,
}: {
  party: string[];
  sheets: Record<string, SheetSummary>;
  characters: Record<string, CharacterState>;
  homebrew: Record<string, HomebrewItem[]>;
  change: (slug: string, changes: CharacterState, note: string) => void;
  /** Open the "give a thing" window for one character (F-158). */
  openGive?: (slug: string) => void;
}): JSX.Element {
  return (
    <section className="inventory-desk">
      <h2>Речі партії</h2>
      {party.map((slug) => (
        <InventoryOf
          key={slug}
          slug={slug}
          sheet={sheets[slug]}
          state={characters[slug] ?? {}}
          homebrew={homebrew[slug] ?? []}
          change={(changes, note) => change(slug, changes, note)}
          {...(openGive === undefined ? {} : { openGive: () => openGive(slug) })}
        />
      ))}
    </section>
  );
}

function InventoryOf({
  slug,
  sheet,
  state,
  homebrew,
  change,
  openGive,
}: {
  slug: string;
  sheet: SheetSummary | undefined;
  state: CharacterState;
  homebrew: HomebrewItem[];
  change: (changes: CharacterState, note: string) => void;
  openGive?: () => void;
}): JSX.Element {
  const term = useTerm();
  const added = countMap(state.holotableItemsAdded);
  const used = countMap(state.holotableItemsUsed);
  const shown = (english: string): string => thingName(term, english);
  const rows = inventoryOf(sheet?.equipment ?? [], homebrew, added, used).filter((r) => r.left > 0);
  const who = sheet?.name ?? name(slug);
  const give = (thing: string, n: number): void =>
    change({ holotableItemsAdded: { ...added, [thing]: (added[thing] ?? 0) + n } }, `майстер дав: ${thing} ×${n}`);
  const take = (key: string, thing: string, n: number): void =>
    change({ holotableItemsUsed: { ...used, [key]: (used[key] ?? 0) + n } }, `майстер забрав: ${thing} ×${n}`);
  return (
    <div className="ds-panel">
      <h3 className="ds-label">{who}</h3>
      <p className="credits-line">Кредити: <b>{creditsOf(sheet?.credits ?? 0, state)}</b></p>
      <Worn slots={sheet?.slots ?? []} />
      <ul className="inventory">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="name">{shown(r.name)}</span>
            <b className="left">×{r.left}</b>
            <span className="buttons">
              <button type="button" title="на одну менше" onClick={() => take(r.key, r.name, 1)}>−1</button>
              <button type="button" title="на одну більше" onClick={() => give(r.name, 1)}>+1</button>
            </span>
          </li>
        ))}
      </ul>
      {openGive !== undefined && (
        <button type="button" className="give-open" onClick={openGive}>+ видати річ — з книги, хомбрю або своєю назвою</button>
      )}
    </div>
  );
}

/** The tabs of the GM's screen (F-102): the same names as on the phone, plus the table. */
type GmView = 'party' | 'story' | 'combat' | 'scene' | 'items' | 'ship' | 'handouts' | 'chat' | 'table' | 'bestiary' | 'gear' | 'powers';

const GM_TABS: [GmView, string][] = [
  ['party', 'Партія'], ['story', 'Сюжет'], ['combat', 'Бій'], ['scene', 'Сцена'], ['items', 'Речі'],
  ['ship', 'Корабель'], ['handouts', 'Роздатки'], ['chat', 'Чат'], ['table', 'Стіл'],
  // The reference as tabs, with search and filters (F-122).
  ['bestiary', 'Бестіарій'], ['gear', 'Предмети'], ['powers', 'Сили й маневри'],
];

/**
 * How wide the feed may be (F-185). The GM drags its left edge, so the numbers are the
 * fence around that: narrower than the floor and the feed stops being readable, wider
 * than the roof and it eats the work it is supposed to stand beside.
 */
export const FEED_WIDTH = { min: 240, start: 320, max: 560 } as const;

/** The feed's width lives in this browser, like the place in the story (F-161). */
const FEED_KEY = 'holotable-gm-feed';

/**
 * Keeps a width inside the fence, and on a narrow laptop leaves the work its own room:
 * `room` is the window's width when there is one. Rounded, because half a pixel of feed
 * is a blurred border and nothing else.
 */
export function clampFeed(px: number, room?: number): number {
  const roof = room === undefined
    ? FEED_WIDTH.max
    : Math.max(FEED_WIDTH.min, Math.min(FEED_WIDTH.max, room - 520));
  return Math.min(Math.max(Math.round(px), FEED_WIDTH.min), roof);
}

/** What the browser remembers, read back: anything that is not a width means "as usual". */
export function feedFromMemory(said: string | null): number {
  const asked = Number(said);
  return said !== null && said.trim() !== '' && Number.isFinite(asked) && asked > 0
    ? clampFeed(asked)
    : FEED_WIDTH.start;
}

/** Where the edge should move to: the handle is on the LEFT, so pulling left widens. */
export function feedAfterDrag(fromWidth: number, fromX: number, toX: number, room?: number): number {
  return clampFeed(fromWidth + (fromX - toX), room);
}

/** The same move from the keyboard; null for a key that is not ours to take. */
export function feedAfterKey(width: number, key: string, big: boolean, room?: number): number | null {
  const step = big ? 48 : 16;
  const to = key === 'ArrowLeft' ? width + step
    : key === 'ArrowRight' ? width - step
      : key === 'Home' ? FEED_WIDTH.max
        : key === 'End' ? FEED_WIDTH.min
          : null;
  return to === null ? null : clampFeed(to, room);
}

function feedRemembered(): number {
  try {
    return feedFromMemory(localStorage.getItem(FEED_KEY));
  } catch {
    return FEED_WIDTH.start;
  }
}

function rememberFeed(px: number): void {
  try {
    localStorage.setItem(FEED_KEY, String(px));
  } catch {
    // A browser with no storage still resizes the feed; it just forgets by morning.
  }
}

const roomNow = (): number | undefined => (typeof window === 'undefined' ? undefined : window.innerWidth);

/**
 * The handle between the work and the feed (F-185): hold the left mouse button and pull,
 * the way a modular window is resized. Arrows do the same from the keyboard, because the
 * canon asks every control to be reachable that way, and a double click puts it back.
 */
function FeedGrip({ width, change, keep }: {
  width: number;
  /** While the mouse is moving: the number changes, nothing is written down yet. */
  change: (px: number) => void;
  /** On release, on a key, on a double click: this is the width to remember. */
  keep: (px: number) => void;
}): JSX.Element {
  const pull = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const fromX = e.clientX;
    const fromWidth = width;
    const room = roomNow();
    let last = width;
    const moved = (ev: PointerEvent): void => {
      last = feedAfterDrag(fromWidth, fromX, ev.clientX, room);
      change(last);
    };
    const let_go = (): void => {
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', let_go);
      document.body.classList.remove('resizing');
      keep(last);
    };
    document.body.classList.add('resizing');
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', let_go);
  };
  const typed = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const to = feedAfterKey(width, e.key, e.shiftKey, roomNow());
    if (to === null) return;
    e.preventDefault();
    keep(to);
  };
  return (
    <div
      className="gm-grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Ширина стрічки: тягни мишкою або стрілками, подвійний клік — типова"
      aria-valuenow={width}
      aria-valuemin={FEED_WIDTH.min}
      aria-valuemax={FEED_WIDTH.max}
      tabIndex={0}
      onPointerDown={pull}
      onDoubleClick={() => keep(FEED_WIDTH.start)}
      onKeyDown={typed}
    />
  );
}

/**
 * The GM's screen (F-102): the whole width of the laptop, tabs in a row across the top
 * (F-185), the feed down the right, the fight as a strip above the work. The same
 * building blocks and the same names as the phone — "the GM's screen follows the same
 * rules" (canon, section 6).
 */
export function GmScreen({
  snapshot,
  controls,
  conditionChoices,
  initialView = 'party',
}: {
  snapshot: Snapshot;
  controls: RefObject<Controls | null>;
  conditionChoices: string[];
  /** Which tab opens first — for a test that wants to look at one. */
  initialView?: GmView;
}): JSX.Element {
  const [view, setView] = useState<GmView>(initialView);
  // How wide the feed stands right now (F-185); the browser remembers it between games.
  const [feed, setFeed] = useState<number>(feedRemembered);
  const keepFeed = (px: number): void => {
    setFeed(px);
    rememberFeed(px);
  };
  useTabInUrl(view);
  const combat = snapshot.combat;
  const current = combat?.order.find((f) => f.id === combat.turn);
  const next = combat === null ? undefined : nextTurn(combat, 'next');
  const after = next === undefined ? undefined : combat?.order.find((f) => f.id === next.turn);
  const party = Object.keys(snapshot.characters).sort((a, b) => name(a).localeCompare(name(b), 'uk'));
  const ships = Object.entries(snapshot.ships);
  // The "give a thing" window (F-158): for one character (card, tab) or anyone (catalogue).
  const [giving, setGiving] = useState<{ fixed?: string; initial?: string } | null>(null);
  const inventoryNow = (slug: string): InventoryRow[] => {
    const state = snapshot.characters[slug] ?? {};
    return inventoryOf(snapshot.sheets[slug]?.equipment ?? [], snapshot.homebrew[slug] ?? [], state.holotableItemsAdded, state.holotableItemsUsed);
  };
  const giveThing = (slug: string, thing: string, n: number): void => {
    const added = countMap(snapshot.characters[slug]?.holotableItemsAdded);
    controls.current?.sendChange(slug, { holotableItemsAdded: { ...added, [thing]: (added[thing] ?? 0) + n } }, `майстер дав: ${thing} ×${String(n)}`);
  };
  const creditsNow = (slug: string): number => creditsOf(snapshot.sheets[slug]?.credits ?? 0, snapshot.characters[slug] ?? {});
  const changeCredits = (slug: string, delta: number): void => {
    const state = snapshot.characters[slug] ?? {};
    const field = delta > 0 ? 'holotableCreditsGiven' : 'holotableCreditsTaken';
    const was = typeof state[field] === 'number' ? (state[field] as number) : 0;
    controls.current?.sendChange(slug, { [field]: was + Math.abs(delta) }, delta > 0 ? `майстер дав: ${String(delta)} кредитів` : `майстер забрав: ${String(-delta)} кредитів`);
  };
  const takeThing = (slug: string, key: string, thing: string, n: number): void => {
    const used = countMap(snapshot.characters[slug]?.holotableItemsUsed);
    controls.current?.sendChange(slug, { holotableItemsUsed: { ...used, [key]: (used[key] ?? 0) + n } }, `майстер забрав: ${thing} ×${String(n)}`);
  };

  return (
    <div className="gm-layout" style={{ '--feed': `${String(feed)}px` } as CSSProperties}>
      {giving !== null && (
        <GiveItem
          party={party.map((slug) => ({ slug, name: snapshot.sheets[slug]?.name ?? name(slug) }))}
          {...(giving.fixed === undefined ? {} : { fixed: giving.fixed })}
          {...(giving.initial === undefined ? {} : { initial: giving.initial })}
          homebrew={snapshot.homebrewFile}
          inventoryOf={inventoryNow}
          give={giveThing}
          take={takeThing}
          credits={{ of: creditsNow, change: changeCredits }}
          close={() => setGiving(null)}
        />
      )}
      <nav className="gm-tabs ds-glass" aria-label="Вкладки майстра">
        {GM_TABS.map(([id, label]) => (
          <button key={id} type="button" className={view === id ? 'on' : undefined} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
            {label}
            {id === 'combat' && combat !== null && <span className="live" title="Бій триває" />}
          </button>
        ))}
        <a href="/?as=ref" target="_blank" rel="noreferrer">Довідник ↗</a>
      </nav>

      <div className="gm-main">
        {/*
          F-180: the state of the evening lies on this computer and nowhere else until the
          session is closed — and that button was not pressed ONCE in thirteen games. So
          while there is something in this session's log, the strip says so and leads to it.
          It is quiet, not alarming: nothing is wrong yet, something is simply not done.
        */}
        {snapshot.session > 0 && snapshot.events.length > 0 && view !== 'table' && (
          <button type="button" className="ds-strip quiet gm-strip" onClick={() => setView('table')}>
            <b>Сесію {nn(snapshot.session)} ще не закрито</b>
            <span>стан вечора лежить лише на цьому компʼютері — закрий сесію, щоб забрати його одним файлом</span>
            <i>›</i>
          </button>
        )}
        {combat !== null && view !== 'combat' && (
          <button type="button" className="ds-strip quiet gm-strip" onClick={() => setView(combat.space === true ? 'ship' : 'combat')}>
            <b>⚔ {combatName(combat)} · раунд {combat.round}</b>
            <span>
              {current === undefined ? 'чекаємо кидки' : `ходить ${current.name}`}
              {after !== undefined && after.id !== current?.id ? ` · далі ${after.name}` : ''}
            </span>
            <i>›</i>
          </button>
        )}

        {view === 'story' && (
          <Story
            party={party}
            send={(title, text, to, extra) => controls.current?.sendHandout(title, text, to, extra)}
            // F-188: the scene's own buttons. Every one of them is an ordinary GM action,
            // checked by the server exactly as a click in the fight tab is.
            doing={{
              fighting: combat !== null,
              // Not just "a fight is on": WHICH fight. A ship joins a space battle only,
              // and a creature a ground one — the F-167 trap, said before the press.
              space: combat?.space === true,
              startCombat: (space) => controls.current?.startCombat(space),
              addEnemies: (name, count, hp, own) => controls.current?.addEnemies(name, count, hp, own),
              addShips: (name, size, tier, count) => controls.current?.addEnemyShips(size, tier, count, name),
              giveItem: giveThing,
            }}
          />
        )}

        {view === 'party' && (
          <>
            <h2>Партія — {party.length}</h2>
            <LevelCallDesk
              party={party}
              call={snapshot.levelCall}
              name={name}
              start={(list) => controls.current?.callLevel(list)}
              confirm={() => controls.current?.confirmLevel()}
              cancel={() => controls.current?.cancelLevel()}
            />
            {snapshot.homebrewProblems.map((p) => (
              <p key={p} className="refusal">{p}</p>
            ))}
            <div className="cards">
              {party.map((slug) => (
                <Card
                  key={slug}
                  slug={slug}
                  state={snapshot.characters[slug] ?? {}}
                  sheet={snapshot.sheets[slug]}
                  conditionChoices={conditionChoices}
                  setConditions={(list) => controls.current?.sendChange(slug, { conditions: list })}
                  {...companionOf(snapshot, slug, (c, changes) => controls.current?.sendChange(c, changes))}
                  setEffects={(list) => controls.current?.sendChange(slug, { holotableEffects: list })}
                  items={withAdded(snapshot.homebrew[slug] ?? [], snapshot.characters[slug] ?? {})}
                  useItem={(item) => controls.current?.useItem(slug, item.name, false)}
                  useFeature={(feature, allies) => controls.current?.useFeature(slug, feature, allies)}
                  party={party}
                  scene={sceneEffects(snapshot.weather)}
                  setInspiration={(on) => controls.current?.sendChange(slug, { hasInspiration: on })}
                  giveItems={() => setGiving({ fixed: slug })}
                  setAlignment={(score) => controls.current?.sendChange(slug, { holotableAlignment: score })}
                  changeHp={(changes) => controls.current?.sendChange(slug, changes)}
                  writeChoice={(choice) => controls.current?.writeChoice(slug, choice)}
                  askPlayer={(gap) => (gap.kind === 'unspent-level'
                    ? controls.current?.callLevel([slug])
                    : controls.current?.ask(slug, gap.text))}
                  asked={[
                    ...snapshot.questions.filter((q) => q.character === slug).map((q) => q.text),
                    ...(snapshot.levelCall?.entries.some((e) => e.character === slug) === true ? ['нерозподілений рівень'] : []),
                  ]}
                />
              ))}
            </div>
            <Rests
              rest={(kind) => controls.current?.sendRest(kind)}
              traits={Object.entries(snapshot.sheets).flatMap(([slug, sh]) =>
                (sh.restTraits ?? []).map((t) => ({ who: sh.name ?? name(slug), name: t.name, text: t.text })))}
            />
          </>
        )}

        {view === 'combat' && (
          <CombatBoard
            combat={combat}
            start={(space) => controls.current?.startCombat(space)}
            roll={(whom, value, said) => controls.current?.rollInitiative(whom, value, said)}
            move={(direction) => controls.current?.advanceTurn(direction)}
            end={(clear) => controls.current?.endCombat(clear)}
            party={snapshot.characters}
            rest={(kind) => controls.current?.sendRest(kind)}
            addEnemies={(monster, count, hp) => controls.current?.addEnemies(monster, count, hp)}
            damageEnemy={(enemy, amount) => controls.current?.damageEnemy(enemy, amount)}
            removeEnemy={(enemy) => controls.current?.removeEnemy(enemy)}
            setEnemyConditions={(enemy, list) => controls.current?.setEnemyConditions(enemy, list)}
            setEnemyEffects={(enemy, list) => controls.current?.setEnemyEffects(enemy, list)}
            conditionChoices={conditionChoices}
            throwDone={() => controls.current?.throwDone()}
            generate={(difficulty, options) => controls.current?.generateEncounter(difficulty, options)}
            proposal={snapshot.encounter}
            events={snapshot.events}
            note={(turn, round, what) => controls.current?.noteTurn(turn, round, what)}
          />
        )}

        {view === 'scene' && (
          <>
            <WeatherBar
              weather={snapshot.weather}
              set={(key) => controls.current?.setWeather(key)}
              roll={(why, value) => controls.current?.rollWeather(why, value)}
              inFight={combat !== null}
            />
            <NpcDesk
              npcs={snapshot.npcs}
              set={(npc, base) => controls.current?.setNpc(npc, base)}
              remove={(id) => controls.current?.removeNpc(id)}
              clear={() => controls.current?.clearNpcs()}
              undoUse={(npc, modifier) => controls.current?.npcUseUndo(npc, modifier)}
            />
          </>
        )}

        {view === 'items' && (
          <>
            <InventoryDesk
              party={party}
              sheets={snapshot.sheets}
              characters={snapshot.characters}
              homebrew={snapshot.homebrew}
              change={(slug, changes, note) => controls.current?.sendChange(slug, changes, note)}
              openGive={(slug) => setGiving({ fixed: slug })}
            />
            <nav className="views">
              <a href="/?as=gm&view=items">Редактор хомбрю-предметів (що вони дають) →</a>
            </nav>
          </>
        )}

        {view === 'bestiary' && (
          <Catalog of="monsters" {...(combat === null ? {} : { addEnemy: (key: string) => controls.current?.addEnemies(key, 1) })} />
        )}
        {view === 'gear' && <Catalog of="items" give={(thing) => setGiving({ initial: thing })} />}
        {view === 'powers' && <Catalog of="powers" />}
        {view === 'ship' && (
          ships.length === 0 ? (
            <p className="hint">Корабля в грі немає.</p>
          ) : (
            <>
              {ships.map(([slug, ship]) => (
                <div key={slug} className="ship-with-fight">
                <SpaceFight
                  summary={ship.summary}
                  combat={combat}
                  initiative={shipInitiative(ship.summary.crew.map((c) => c.character), combat)}
                  start={() => controls.current?.startCombat(true)}
                  end={() => controls.current?.endCombat([])}
                  turn={() => controls.current?.shipTurn(slug, true)}
                  enemies={{
                    add: (size, tier, count, name) => controls.current?.addEnemyShips(size, tier, count, name),
                    damage: (enemy, amount) => controls.current?.damageEnemy(enemy, amount),
                    remove: (enemy) => controls.current?.removeEnemy(enemy),
                  }}
                  generator={(
                    <Generator
                      generate={(difficulty, options) => controls.current?.generateEncounter(difficulty, options)}
                      proposal={snapshot.encounter}
                      add={() => undefined}
                      space={{ addShips: (size, tier, count) => controls.current?.addEnemyShips(size, tier, count) }}
                    />
                  )}
                />
                <ShipPanel
                  summary={ship.summary}
                  state={ship.state}
                  damage={(amount, options) => controls.current?.shipDamage(slug, amount, options)}
                  set={(changes) => controls.current?.shipSet(slug, changes)}
                  turn={(regenerate, recovered) => controls.current?.shipTurn(slug, regenerate, recovered)}
                  destructionSave={(roll) => controls.current?.shipDestructionSave(slug, roll)}
                  move={(from, to) => controls.current?.shipPower(slug, from, to)}
                  seat={(deployment, who) => controls.current?.crewSet(slug, deployment, who)}
                  fighting={combat?.space === true}
                  initiative={shipInitiative(ship.summary.crew.map((c) => c.character), combat)}
                  party={snapshot.characters}
                  exhaustionLevels={snapshot.exhaustionLevels}
                  systemDamageLevels={snapshot.systemDamageLevels}
                />
                <ShipLevelLinks slug={slug} summary={ship.summary} name={name} />
                </div>
              ))}
              <nav className="views">
                <a href="/?as=ship" target="_blank" rel="noreferrer">Лист корабля ↗</a>
              </nav>
            </>
          )
        )}

        {view === 'chat' && (
          <Chat
            self={CHAT_GM}
            party={party}
            messages={snapshot.chat}
            send={(members, text) => controls.current?.sendChat(members, text)}
          />
        )}

        {view === 'handouts' && (
          <HandoutDesk
            party={party}
            handouts={snapshot.handouts}
            send={(title, text, to) => controls.current?.sendHandout(title, text, to)}
            withdraw={(handout, from) => controls.current?.withdrawHandout(handout, from)}
          />
        )}

        {view === 'table' && (
          <>
            <section>
              <h2>За столом — {snapshot.clients.length}</h2>
              <ul className="who-here">
                {snapshot.clients.map((k) => (
                  <li key={k.id}>
                    <span className={`role role-${k.role}`}>{k.role === 'gm' ? 'М' : 'Г'}</span>
                    <span className="name">{k.role === 'gm' ? 'Майстер' : name(k.character)}</span>
                    {k.id === snapshot.me && <span className="tag">це ти</span>}
                  </li>
                ))}
              </ul>
            </section>
            <CountsSwitch
              characters={party}
              counts={snapshot.counts}
              set={(slug, who) => controls.current?.setCounts(slug, who)}
            />
            <section className="rests">
              <h2>Друк</h2>
              <div className="buttons">
                <a className="button-like" href="/?as=print" target="_blank" rel="noreferrer">
                  Роздрукувати всіх
                  <small>пʼять аркушів A4 українською; якщо ноутбук вимкнеться — гра йде на папері</small>
                </a>
              </div>
              {ships.length > 0 && <ShipPrintLinks />}
            </section>
            <Session
              session={snapshot.session}
              lastClosed={snapshot.lastClosed}
              handouts={snapshot.handouts}
              close={() => controls.current?.closeSession()}
            />
            <nav className="views">
              <a href="/?as=gm&view=glossary">Глосарій термінів →</a>
              <a href="/?as=gm&view=items">Хомбрю-предмети →</a>
            </nav>
          </>
        )}
      </div>

      <FeedGrip width={feed} change={setFeed} keep={keepFeed} />

      <aside className="gm-feed">
        <Feed
          events={snapshot.events}
          fights={snapshot.fights}
          sceneNotes={snapshot.sceneNotes}
          undoScene={(undo) => controls.current?.undoScene(undo)}
          rawNotes={snapshot.rawNotes}
          undoRaw={(id) => controls.current?.undoRaw(id)}
          undo={(row) =>
            // Relative to where the run ended: undo takes back THIS change, and what
            // others did since stays (F-045).
            controls.current?.sendChange(row.character, undoOf(row), undoNote(row), { [row.field]: row.to })
          }
        />
      </aside>
    </div>
  );
}

/** Ukrainian and English side by side, or one of them (F-025). Per viewer. */
function ModeSwitch({ mode, change }: { mode: TermMode; change: (m: TermMode) => void }): JSX.Element {
  return (
    <div className="mode-switch" role="group" aria-label="Мова термінів">
      {(Object.keys(MODE_LABELS) as TermMode[]).map((m) => (
        <button key={m} type="button" className={m === mode ? 'on' : undefined} onClick={() => change(m)}>
          {MODE_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

function PlayerSheet({
  character,
  snapshot,
  controls,
}: {
  character: string | undefined;
  snapshot: Snapshot;
  controls: RefObject<Controls | null>;
}): JSX.Element {
  if (character === undefined) {
    return (
      <section>
        <p className="hint">
          Відкрий сторінку з іменем персонажа в адресі, наприклад
          <code> ?as=player&amp;character=krinzh-dor</code>
        </p>
      </section>
    );
  }
  // What the player sees includes what they pressed and the server has not confirmed
  // yet (F-046) — with no wifi the number still moves, marked as not sent.
  const state = withQueued(snapshot.characters[character], snapshot.queued, character);
  if (state === undefined) {
    return (
      <section>
        {Object.keys(snapshot.characters).length === 0
          ? <p className="hint">Чекаю стан від сервера…</p>
          : <NotAtTheTable />}
      </section>
    );
  }
  // The combat screen may be named too: with no fight going on it falls back to the sheet.
  return <PhoneScreen character={character} snapshot={snapshot} controls={controls} {...tabFromUrl<PhoneView>([...PHONE_TABS.map(([id]) => id), 'combat'])} />;
}

/**
 * A tab named in the address, `?tab=items`, opens first (F-104): a bookmark to the GM's
 * inventory, a link straight to a phone's handouts.
 */
function tabFromUrl<T extends string>(tabs: T[]): { initialView?: T } {
  const wanted = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('tab');
  return tabs.includes(wanted as T) ? { initialView: wanted as T } : {};
}

/**
 * Keep the open tab in the address (F-121): back from the reference — or a reload — lands
 * on the same tab rather than the first one. Replaces, so tabs do not fill the history.
 */
function useTabInUrl(view: string): void {
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get('tab') === view) return;
    url.searchParams.set('tab', view);
    history.replaceState(history.state, '', url);
  }, [view]);
}

/** The tabs of the player's phone (F-101), always in the same places. */
type PhoneView = 'sheet' | 'scene' | 'items' | 'ship' | 'handouts' | 'about' | 'chat' | 'combat';

const SEEN_KEY = (character: string): string => `holotable-seen-handouts-${character}`;
const CHAT_SEEN_KEY = (character: string): string => `holotable-seen-chat-${character}`;

/** Handouts this phone has already opened: kept in the browser, a person's own memory. */
function readSeen(character: string): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY(character));
    const list: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Messages this phone has already read (F-187): the same per-browser memory. */
function readChatSeen(character: string): string[] {
  try {
    const raw = localStorage.getItem(CHAT_SEEN_KEY(character));
    const list: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeChatSeen(character: string, ids: string[]): void {
  try {
    localStorage.setItem(CHAT_SEEN_KEY(character), JSON.stringify(ids));
  } catch {
    // Same as above: a private window just shows the mark again after a reload.
  }
}

function writeSeen(character: string, ids: string[]): void {
  try {
    localStorage.setItem(SEEN_KEY(character), JSON.stringify(ids));
  } catch {
    // A private window may refuse storage; the strip then shows again after a reload.
  }
}

const PHONE_ABILITIES: [string, string][] = [
  ['Strength', 'СИЛ'], ['Dexterity', 'СПР'], ['Constitution', 'СТА'],
  ['Intelligence', 'ІНТ'], ['Wisdom', 'МУД'], ['Charisma', 'ХАР'],
];

/**
 * The book's conditions to choose from (F-056), without exhaustion, which has levels of
 * its own. One list for both screens: the phone used to have no list at all and took a
 * typed word instead (F-175), so a misspelling made a condition the books never heard of.
 */
export function conditionsOf(glossaryIndex: { kind: string; english: string }[]): string[] {
  return glossaryIndex
    .filter((r) => r.kind === 'condition' && r.english !== 'Exhaustion')
    .map((r) => r.english)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * The player's phone (F-101): the status strip with the numbers that matter right now,
 * the urgent strips for combat and handouts at the top, five tabs at the bottom, and the
 * combat screen over the tabs. The layout is the canon's, section 6.
 */
export function PhoneScreen({
  character,
  snapshot,
  controls,
  initialView = 'sheet',
}: {
  character: string;
  snapshot: Snapshot;
  controls: RefObject<Controls | null>;
  /** Which tab opens first — for a test that wants to look at one. */
  initialView?: PhoneView;
}): JSX.Element {
  const phoneTerm = useTerm();
  const [chosen, setView] = useState<PhoneView>(initialView);
  const [seen, setSeen] = useState<string[]>(() => readSeen(character));
  /** The ending of a level the player has read (F-213): the card goes, the next one comes. */
  const [readEnding, setReadEnding] = useState<LevelCallEnded | null>(null);
  const [chatSeen, setChatSeen] = useState<string[]>(() => readChatSeen(character));
  const state = withQueued(snapshot.characters[character], snapshot.queued, character) ?? {};
  const waiting = queuedFields(snapshot.queued, character);
  const sheet = snapshot.sheets[character];
  // The base is the very state this render computed the new number from — not whatever
  // the connection holds by the time the click lands — so taps faster than a re-render
  // each count once (F-046).
  const sendChange = (changes: CharacterState): void => {
    controls.current?.sendChange(character, changes, undefined, baseFor(state, changes));
  };
  const combat = snapshot.combat;
  // The fight ended while its screen was open: back to the tabs.
  const view: PhoneView = chosen === 'combat' && combat === null ? 'sheet' : chosen;
  useTabInUrl(view);
  const unread = snapshot.handouts.filter((h) => !seen.includes(h.id));
  // Messages nobody on this phone has read yet (F-187): a player's own messages are read
  // by definition — they wrote them.
  const unreadChat = snapshot.chat
    .filter((m) => m.author.character !== character && !chatSeen.includes(m.id))
    .map((m) => m.id);
  const markChatRead = (ids: string[]): void => {
    const all = [...new Set([...chatSeen, ...ids])];
    setChatSeen(all);
    writeChatSeen(character, all);
  };
  const openHandouts = (): void => {
    const ids = snapshot.handouts.map((h) => h.id);
    setSeen(ids);
    writeSeen(character, ids);
    setView('handouts');
  };
  // Handouts that arrive while the tab is open are read as they come.
  useEffect(() => {
    if (view === 'handouts' && unread.length > 0) {
      const ids = snapshot.handouts.map((h) => h.id);
      setSeen(ids);
      writeSeen(character, ids);
    }
  }, [view, unread.length, snapshot.handouts, character]);

  const effects = (Array.isArray(state.holotableEffects) ? state.holotableEffects : []) as HolotableEffect[];
  const scene = sceneEffects(snapshot.weather);
  const counts = whoCounts(snapshot.counts, character);

  // The sky behind the phone is the character's alignment (F-115), drifting with it.
  const alignment = asAlignment(state.holotableAlignment);
  useEffect(() => {
    const root = document.documentElement.style;
    const vars = nebulaStyle(alignment);
    for (const [key, value] of Object.entries(vars)) root.setProperty(key, value);
    return () => {
      for (const key of Object.keys(vars)) root.removeProperty(key);
    };
  }, [alignment]);

  return (
    <div className="phone">
      <StatusStrip
        character={character}
        sheet={sheet}
        state={state}
        effectsCount={effects.length + scene.length}
        toggleEffects={() => {
          // One list of effects, on the sheet tab (F-119): the button leads there.
          setView('sheet');
          requestAnimationFrame(() => document.getElementById('my-effects')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }}
      />
      <UrgentStrips
        combat={combat}
        character={character}
        unread={unread}
        unreadChat={unreadChat.length}
        openCombat={() => setView('combat')}
        openHandouts={openHandouts}
        openChat={() => setView('chat')}
      />
      <PhoneQuestions questions={snapshot.questions} answer={(question, ability) => controls.current?.answer(question, ability)} />
      {(() => {
        // A level called at the table (F-137): the phone gets its own entry only.
        const entry = snapshot.levelCall?.entries.find((e) => e.character === character);
        // The call is over (F-213): how, until the player has read it.
        const over = snapshot.levelEnded?.entries.find((e) => e.character === character);
        if (entry === undefined && over !== undefined && snapshot.levelEnded !== readEnding) {
          const ended = snapshot.levelEnded as LevelCallEnded;
          return <PhoneLevelOver reason={ended.reason} entry={over} dismiss={() => setReadEnding(ended)} />;
        }
        return entry === undefined ? null : (
          <PhoneLevelUp
            who={character}
            name={name(character)}
            entry={entry}
            term={(kind, english) => showTerm(snapshot.glossary, readMode(), kind, english)}
            send={(choice) => controls.current?.sendLevelDraft(choice)}
          />
        );
      })()}

      <div className="phone-body">
        {view === 'combat' && combat !== null && (
          <section className="phone-combat">
            <div className="phone-back">
              <button type="button" className="ds-btn" onClick={() => setView('sheet')}>← до вкладок</button>
              <span className="ds-label">{combatName(combat)} · раунд {combat.round}</span>
            </div>
            {/* In a space fight the turn is the station's (F-125). */}
            {combat.turn === character && combat.space === true && (() => {
              const seat = Object.values(snapshot.ships).find((s) => s.summary.crew.some((c) => c.character === character));
              const deployment = seat?.summary.crew.find((c) => c.character === character)?.deployment;
              return seat === undefined || deployment === undefined ? (
                <section className="my-turn">
                  <h2>Твій хід · космічний бій</h2>
                  <p className="hint">Ти не на станції — майстер садить на «Кораблі». Скажи майстрові, що робиш.</p>
                  <button type="button" className="done" onClick={() => controls.current?.turnDone()}>Хід завершено</button>
                </section>
              ) : (
                <StationTurn
                  ship={seat.summary}
                  deployment={deployment}
                  sheet={sheet}
                  actions={snapshot.roleActions}
                  counts={counts}
                  fire={(weapon, value, said) => controls.current?.attackRoll(character, weapon, value, said)}
                  done={() => controls.current?.turnDone()}
                />
              );
            })()}
            {combat.turn === character && combat.space !== true && sheet !== undefined && (
              <MyTurn
                combat={combat}
                character={character}
                sheet={sheet}
                state={state}
                counts={counts}
                attack={(weapon, value, said) => controls.current?.attackRoll(character, weapon, value, said)}
                spend={(field) => sendChange({ [field]: (typeof state[field] === 'number' ? (state[field] as number) : 0) + 1 })}
                use={(changes, note, base) => controls.current?.sendChange(character, changes, note, base)}
                party={Object.keys(snapshot.sheets).filter((slug) => slug !== character).sort((a, b) => name(a).localeCompare(name(b), 'uk'))}
                done={() => controls.current?.turnDone()}
                {...(Object.values(snapshot.companions).some((c) => c.owner === character) ? { companionRules: snapshot.companionRules } : {})}
              />
            )}
            <MyInitiative
              combat={combat}
              character={character}
              counts={counts}
              roll={(value, said, whom) => controls.current?.rollInitiative(whom ?? character, value, said)}
            />
          </section>
        )}

        {view === 'sheet' && (
          <>
            <section className="ds-panel" id="my-effects">
              <h2 className="ds-label">Діє на тебе</h2>
              {effects.length + scene.length === 0 ? (
                <p className="hint">Зараз на тебе нічого не діє.</p>
              ) : (
                <Effects list={effects} scene={scene} />
              )}
            </section>
            <RestNote rest={snapshot.lastRest} character={character} />
            {sheet !== undefined && sheet.maxHitPoints - (typeof state.hitPointsLost === 'number' ? state.hitPointsLost : 0) <= 0 && (
              <DeathSavesBlock state={state} roll={(value) => controls.current?.deathSave(character, value)} />
            )}
            {sheet !== undefined && <AbilitiesPanel sheet={sheet} />}
            {sheet !== undefined && <SkillsPanel sheet={sheet} />}
            {sheet !== undefined && (
              <FeaturesPanel
                sheet={sheet}
                state={state}
                spend={(changes, note, base) => controls.current?.sendChange(character, changes, note, base)}
              />
            )}
            {sheet !== undefined && (
              <WeaponsPanel
                sheet={sheet}
                counts={counts}
                state={state}
                inventory={inventoryOf(sheet.equipment, snapshot.homebrew[character] ?? [], state.holotableItemsAdded, state.holotableItemsUsed)}
                change={(changes, note, base) => controls.current?.sendChange(character, changes, note, base)}
                spendCell={(item) => controls.current?.useItem(character, item, true)}
              />
            )}
            {sheet !== undefined && (
              <ActionsPanel
                sheet={sheet}
                state={state}
                party={Object.keys(snapshot.sheets).filter((slug) => slug !== character).sort((a, b) => name(a).localeCompare(name(b), 'uk'))}
                use={(changes, note, base) => controls.current?.sendChange(character, changes, note, base)}
              />
            )}
            <h2>Мій стан</h2>
            <Managed
              state={state}
              waiting={waiting}
              sendChange={sendChange}
              choices={snapshot.conditionNames}
              {...(sheet === undefined ? {} : { maxHitPoints: sheet.maxHitPoints })}
              restTraits={sheet?.restTraits ?? []}
            />
            {(() => {
              const mine = companionOf(snapshot, character, (c, changes) => controls.current?.sendChange(c, changes)).companion;
              return mine === undefined ? null : <CompanionBlock {...mine} />;
            })()}
            {sheet !== undefined && sheet.hitDice.length > 0 && (
              <HitDice
                state={state}
                dice={sheet.hitDice}
                constitutionModifier={sheet.abilityModifiers['Constitution'] ?? 0}
                counts={counts}
                send={(changes, note) => controls.current?.sendChange(character, changes, note, baseFor(state, changes))}
              />
            )}
            <nav className="views">
              <a href="/?as=ref">Довідник: сили, предмети, правила →</a>
              <a href="/?choose">Інший персонаж →</a>
            </nav>
          </>
        )}

        {view === 'scene' && (
          <>
            <NpcCards
              npcs={snapshot.npcs}
              character={character}
              usable={inventoryOf(sheet?.equipment ?? [], snapshot.homebrew[character] ?? [], state.holotableItemsAdded, state.holotableItemsUsed)
                .filter((r) => r.left > 0 && !r.equipped).map((r) => r.name)}
              use={(npc, item) => controls.current?.npcUse(npc, character, item)}
            />
            <WeatherBar weather={snapshot.weather} />
            {snapshot.npcs.length === 0 && snapshot.weather === null && <p className="hint">У сцені поки нікого й нічого.</p>}
            <p className="hint">За столом зараз: {snapshot.clients.length}</p>
          </>
        )}

        {view === 'items' && (
          <>
            <h2>Речі</h2>
            <Worn slots={sheet?.slots ?? []} />
            {withAdded(snapshot.homebrew[character] ?? [], state).length > 0 && (
              <Effects
                list={effects}
                items={withAdded(snapshot.homebrew[character] ?? [], state)}
                {...(state.holotableItemsUsed === undefined ? {} : { used: state.holotableItemsUsed })}
                use={(item) => controls.current?.useItem(character, item.name, true)}
                drop={(item) => controls.current?.dropItem(character, item.name)}
              />
            )}
            <Throwables
              items={withAdded(snapshot.homebrew[character] ?? [], state)}
              {...(state.holotableItemsUsed === undefined ? {} : { used: state.holotableItemsUsed })}
              throwItem={(item, total) => controls.current?.throwItem(character, item, total)}
            />
            <p className="credits-line">Кредити: <b>{creditsOf(sheet?.credits ?? 0, state)}</b></p>
            <ul className="inventory">
              {inventoryOf(sheet?.equipment ?? [], snapshot.homebrew[character] ?? [], state.holotableItemsAdded, state.holotableItemsUsed)
                .filter((row) => row.left > 0 && row.homebrew === undefined)
                .map((row) => (
                  <li key={row.key}>
                    <span className="name">{thingName(phoneTerm, row.name)}</span>
                    <b className="left">×{row.left}</b>
                    <ItemAction
                      row={row}
                      state={state}
                      wear={(changes, note, base) => controls.current?.sendChange(character, changes, note, base)}
                      use={() => controls.current?.useItem(character, row.name, true)}
                    />
                    <DropButton name={row.name} drop={() => controls.current?.dropItem(character, row.name)} />
                  </li>
                ))}
            </ul>
          </>
        )}

        {view === 'ship' && (
          <>
            {Object.keys(snapshot.ships).length === 0 ? (
              <p className="hint">Корабля в грі немає.</p>
            ) : (
              <>
                {Object.entries(snapshot.ships).map(([slug, ship]) => (
                  <ShipStrip
                    key={slug}
                    summary={ship.summary}
                    state={ship.state}
                    character={character}
                    {...(snapshot.characters[character] === undefined ? {} : { crewState: snapshot.characters[character] })}
                    exhaustionLevels={snapshot.exhaustionLevels}
                    systemDamageLevels={snapshot.systemDamageLevels}
                    move={(from, to) => controls.current?.shipPower(slug, from, to)}
                  />
                ))}
                {/* Only a fight in space is the station's fight (F-167). On the ground the
                    strip above already says a fight is on, and it says it without the word
                    "space" — the card used to contradict it on the same screen. */}
                <MyStation card={snapshot.roleCard} actions={snapshot.roleActions} fighting={snapshot.combat?.space === true} />
                <nav className="views">
                  <a href="/?as=ship">Лист корабля →</a>
                </nav>
              </>
            )}
          </>
        )}

        {view === 'handouts' && (
          snapshot.handouts.length === 0 ? <p className="hint">Роздаток від майстра ще немає.</p> : <Handouts handouts={snapshot.handouts} />
        )}

        {view === 'about' && <AboutTab profile={snapshot.profiles[character]} />}

        {view === 'chat' && (
          <Chat
            self={character}
            party={[CHAT_GM, ...Object.keys(snapshot.sheets).filter((slug) => slug !== character).sort((a, b) => name(a).localeCompare(name(b), 'uk'))]}
            messages={snapshot.chat}
            unread={unreadChat}
            send={(members, text) => controls.current?.sendChat(members, text)}
            onRead={markChatRead}
          />
        )}
      </div>

      <PhoneTabs view={view} choose={(v) => (v === 'handouts' ? openHandouts() : setView(v))} unread={unread.length} />
    </div>
  );
}

/**
 * Who the character is (F-177): the biography the player wrote on sw5e.com — background,
 * alignment, the four traits of the book, looks, languages and training.
 *
 * None of it was reaching the phone at all. The text lives in the character's export and
 * went only to paper (F-144): `SheetDetails` carried the alignment and the languages and
 * nothing else, so there was no biography to show even if a tab had existed. It is a tab
 * of its own on purpose — the owner's words: this should not go on the main screen.
 *
 * Everything here is the player's own text, in the player's own words, and the app
 * translates none of it.
 */
export function AboutTab({ profile }: { profile?: CharacterProfile | undefined }): JSX.Element {
  if (profile === undefined) {
    return <p className="hint">Про цього персонажа лист нічого не розповідає.</p>;
  }
  const { looks, traits, proficiencies, languages } = profile;
  const empty = looks.length + traits.length + proficiencies.length + languages.length === 0
    && profile.appearance === '' && profile.backstory === '' && profile.notes === '';
  if (empty) return <p className="hint">Про цього персонажа лист нічого не розповідає.</p>;
  return (
    <>
      {traits.length > 0 && (
        <section className="ds-panel about-traits">
          <h2 className="ds-label">Характер</h2>
          {traits.map((row) => (
            <p key={row.label} className="about-row"><b>{row.label}:</b> {row.value}</p>
          ))}
        </section>
      )}
      {(looks.length > 0 || profile.appearance !== '') && (
        <section className="ds-panel about-looks">
          <h2 className="ds-label">Вигляд</h2>
          {looks.length > 0 && (
            <p className="about-facts">
              {looks.map((row) => (
                <span key={row.label} className="about-fact"><small>{row.label}</small> {row.value}</span>
              ))}
            </p>
          )}
          {profile.appearance !== '' && <p className="about-row">{profile.appearance}</p>}
        </section>
      )}
      {profile.backstory !== '' && (
        <section className="ds-panel about-story">
          <h2 className="ds-label">Передісторія</h2>
          <p className="about-text">{profile.backstory}</p>
        </section>
      )}
      {(languages.length > 0 || proficiencies.length > 0) && (
        <section className="ds-panel about-known">
          <h2 className="ds-label">Мови й володіння</h2>
          {languages.length > 0 && <p className="about-row"><b>Мови:</b> {languages.join(', ')}</p>}
          {proficiencies.map((group) => (
            <p key={group.label} className="about-row"><b>{group.label}:</b> {group.names.join(', ')}</p>
          ))}
        </section>
      )}
      {profile.notes !== '' && (
        <section className="ds-panel about-notes">
          <h2 className="ds-label">Нотатки гравця</h2>
          <p className="about-text">{profile.notes}</p>
        </section>
      )}
    </>
  );
}

/** The numbers that matter right now, always at the top of the phone (F-101). */
export function StatusStrip({
  character,
  sheet,
  state,
  effectsCount,
  toggleEffects,
}: {
  character: string;
  sheet: SheetSummary | undefined;
  state: CharacterState;
  effectsCount: number;
  toggleEffects: () => void;
}): JSX.Element {
  const lost = typeof state.hitPointsLost === 'number' ? state.hitPointsLost : 0;
  const temporary = typeof state.temporaryHitPoints === 'number' ? state.temporaryHitPoints : 0;
  const max = sheet?.maxHitPoints ?? 0;
  const left = Math.max(0, max - lost);
  const share = max === 0 ? 0 : left / max;
  const speed = sheet?.details.speed.walk ?? null;
  const term = useTerm();
  // The same words as the GM's card: species and class through the glossary.
  const line = sheet === undefined ? '' : sheet.classes === undefined
    ? sheet.line
    : [
        ...(sheet.species === null ? [] : [term('species', sheet.species)]),
        sheet.classes.map((c) => `${term('class', c.name)} ${c.levels}`).join(' / '),
      ].join(' · ');
  return (
    <header className="status-strip ds-glass">
      <div className="who">
        <div className="nm">
          <b>{sheet?.name ?? name(character)}</b>
          {sheet !== undefined && <span>{line}</span>}
          {/* The player sees their own alignment too — it is their sheet (F-115). */}
          {asAlignment(state.holotableAlignment) !== undefined && (
            <span className="alignment-line">{alignmentText(asAlignment(state.holotableAlignment) ?? 0)}</span>
          )}
        </div>
        <button type="button" className="fx-chip" onClick={toggleEffects} aria-label="Що на мене діє">
          ◆ ефекти {effectsCount}
        </button>
      </div>
      {sheet !== undefined && (
        <div className="stats">
          <span className="st hp">
            <small>ХП</small>
            <b className="ds-num">{left}</b>
            {effectSources(sheet, 'hitPoints').length > 0
              ? <Tip className="fx max" text={fromEffects(effectSources(sheet, 'hitPoints'))}>/{max}</Tip>
              : <i>/{max}</i>}
            {temporary > 0 && <em> +{temporary}</em>}
            <span className={`hpbar${share <= 0.25 ? ' low' : ''}`} style={{ ['--hp' as string]: `${Math.round(share * 100)}%` }} />
          </span>
          <span className="st"><small>КБ</small> <Lit sheet={sheet} what="armorClass">{sheet.armorClass}</Lit></span>
          <span className="st"><small>Ініц</small> <Lit sheet={sheet} what="initiative">{signed(sheet.initiative)}</Lit></span>
          {speed !== null && <span className="st"><small>Швид</small> <b className="ds-num">{speed}</b></span>}
          {state.hasInspiration === true && <span className="insp" title="Натхнення">★</span>}
        </div>
      )}
    </header>
  );
}

/**
 * Damage (negative) or healing (positive) as a change of state (F-116). Damage takes
 * temporary hit points first, then real ones, as the book says; hit points stay between
 * 0 and the maximum, and healing leaves temporary ones alone.
 */
export function hitPointChange(state: CharacterState, max: number, amount: number): CharacterState {
  const lost = asNumber(state.hitPointsLost);
  const temporary = asNumber(state.temporaryHitPoints);
  if (amount >= 0) return { hitPointsLost: Math.max(0, lost - amount) };
  // Damage at 0 hit points is a failed death save, and a stable creature stops being
  // stable (the book, "Stabilizing a Creature"; F-117).
  if (lost >= max && temporary === 0) {
    const d = deathSavesOf(state);
    const wasStable = d.successes >= DEATH_SAVES_LIMIT;
    return { deathSaves: { successes: wasStable ? 0 : d.successes, failures: Math.min(DEATH_SAVES_LIMIT, (wasStable ? 0 : d.failures) + 1) } };
  }
  const damage = -amount;
  const soaked = Math.min(temporary, damage);
  return {
    ...(soaked > 0 ? { temporaryHitPoints: temporary - soaked } : {}),
    hitPointsLost: Math.min(max, lost + damage - soaked),
  };
}

/**
 * The GM's hit point buttons on a card (F-116): steps of damage and healing, a number
 * typed in for a bigger hit, and temporary hit points. Every press is a line in the log.
 */
function HitPointControls({ state, max, change }: { state: CharacterState; max: number; change: (changes: CharacterState) => void }): JSX.Element {
  const [typed, setTyped] = useState('');
  const temporary = asNumber(state.temporaryHitPoints);
  const amount = (): number | null => {
    const n = Number(typed);
    return typed.trim() !== '' && Number.isInteger(n) && n > 0 ? n : null;
  };
  const apply = (n: number): void => {
    change(hitPointChange(state, max, n));
    setTyped('');
  };
  return (
    <div className="gm-hp">
      <span className="steps">
        ХП
        {[-5, -1, 1, 5].map((step) => (
          <button key={step} type="button" onClick={() => apply(step)} aria-label={step < 0 ? `шкода ${-step}` : `лікування ${step}`}>
            {step < 0 ? `−${-step}` : `+${step}`}
          </button>
        ))}
      </span>
      <form className="add" noValidate onSubmit={(ev) => ev.preventDefault()}>
        <input type="number" min={1} value={typed} onChange={(ev) => setTyped(ev.target.value)} placeholder="ХП" aria-label="Скільки ХП" />
        <button type="button" onClick={() => { const n = amount(); if (n !== null) apply(-n); }}>шкода</button>
        <button type="button" onClick={() => { const n = amount(); if (n !== null) apply(n); }}>лікування</button>
      </form>
      <span className="steps temp">
        тимчасові {temporary}
        <button type="button" disabled={temporary === 0} onClick={() => change({ temporaryHitPoints: Math.max(0, temporary - 1) })} aria-label="тимчасові −1">−1</button>
        <button type="button" onClick={() => change({ temporaryHitPoints: temporary + 1 })} aria-label="тимчасові +1">+1</button>
        <button type="button" onClick={() => change({ temporaryHitPoints: temporary + 5 })} aria-label="тимчасові +5">+5</button>
      </span>
    </div>
  );
}

/** The alignment in a character's state, if the GM has set one (F-115). */
function asAlignment(value: StateValue | undefined): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

/** Whether the character wields the Force — then the book's scale is theirs as written. */
function usesForce(sheet: SheetSummary): boolean {
  return sheet.forcePoints !== undefined;
}

/** The score, then the tier in Ukrainian with the book's name in brackets. */
function alignmentText(score: number): string {
  const tier = alignmentTier(score);
  return tier.en === 'Balanced' && score === 0 ? 'Balanced · Рівновага' : `${alignmentWords(score)} · ${tier.uk} (${tier.en})`;
}

/**
 * The GM's alignment scale on a card (F-115): the score as the book writes it, the tier in
 * both languages, steps towards the light or the dark, and a number typed in. A step
 * the other way first takes points off, as the book says, because it is one signed scale.
 * For a character without the Force the same scale is marked as a house rule.
 */
function AlignmentScale({ score, force, set }: { score: number; force: boolean; set: (score: number) => void }): JSX.Element {
  const [typed, setTyped] = useState('');
  const clamp = (n: number): number => Math.max(-ALIGNMENT_LIMIT, Math.min(ALIGNMENT_LIMIT, n));
  const steps: [string, number][] = [['+5 світла', 5], ['+1 світла', 1], ['+1 темряви', -1], ['+5 темряви', -5]];
  return (
    <div className="alignment">
      <span className="score">{alignmentWords(score)}</span>
      <span className="tier">{alignmentText(score).split(' · ').slice(1).join(' · ')}</span>
      {!force && <span className="house">добродій / злодій — домашнє правило: у книзі шкала лише для Сили</span>}
      <span className="steps">
        {steps.map(([label, step]) => (
          <button
            key={label}
            type="button"
            disabled={clamp(score + step) === score}
            onClick={() => set(clamp(score + step))}
          >
            {label}
          </button>
        ))}
      </span>
      <form
        className="add"
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          const n = Number(typed);
          if (typed.trim() === '' || !Number.isInteger(n) || Math.abs(n) > ALIGNMENT_LIMIT) return;
          set(n);
          setTyped('');
        }}
      >
        <input
          type="number"
          value={typed}
          onChange={(ev) => setTyped(ev.target.value)}
          placeholder="−100…100"
          aria-label="Схильність числом: світло — плюс, темрява — мінус"
        />
        <button type="submit">поставити</button>
      </form>
    </div>
  );
}

/** A big number on the phone: lit, and saying why, when an effect changed it (F-103). */
function Lit({ sheet, what, children }: { sheet: SheetSummary; what: string; children: ReactNode }): JSX.Element {
  const sources = effectSources(sheet, what);
  return sources.length === 0
    ? <b className="ds-num">{children}</b>
    : <Tip className="ds-num fx" text={fromEffects(sources)}>{children}</Tip>;
}

/** What the fight is called on every screen (F-123). */
export function combatName(combat: CombatState): string {
  return combat.space === true ? 'Космічний бій' : 'Бій';
}

/** Combat and new handouts, at the top where nobody misses them (F-101, canon section 6). */
export function UrgentStrips({
  combat,
  character,
  unread,
  unreadChat = 0,
  openCombat,
  openHandouts,
  openChat,
}: {
  combat: CombatState | null;
  character: string;
  unread: Handout[];
  /** How many messages nobody has read on this phone yet (F-187). */
  unreadChat?: number;
  openCombat: () => void;
  openHandouts: () => void;
  openChat?: () => void;
}): JSX.Element | null {
  const mine = combat?.order.find((f) => f.character === character && f.kind === 'character');
  const current = combat?.order.find((f) => f.id === combat.turn);
  if (combat === null && unread.length === 0 && unreadChat === 0) return null;
  const newest = unread[unread.length - 1];
  return (
    <div className="urgent">
      {combat !== null && (
        mine !== undefined && mine.roll === null ? (
          <button type="button" className="ds-strip live" onClick={openCombat}>
            <b>⚔ {combatName(combat)} почався</b><span>Раунд {combat.round} · кинь ініціативу</span><i>›</i>
          </button>
        ) : combat.turn === character ? (
          <button type="button" className="ds-strip turn live" onClick={openCombat}>
            <b>Твій хід</b><span>раунд {combat.round}</span><i>›</i>
          </button>
        ) : (
          <button type="button" className="ds-strip quiet" onClick={openCombat}>
            <b>⚔ {combatName(combat)} · раунд {combat.round}</b>
            <span>{current === undefined ? 'чекаємо кидки' : `ходить ${current.name}`}</span><i>›</i>
          </button>
        )
      )}
      {newest !== undefined && (
        <button type="button" className="ds-strip mail live" onClick={openHandouts}>
          <b>✉ Нова роздатка</b><span>{newest.title}{unread.length > 1 ? ` · і ще ${unread.length - 1}` : ''}</span><i>›</i>
        </button>
      )}
      {/*
        A message is as urgent as a handout and arrives the same way (F-187): a strip from
        the top, wherever the player is standing, because the thing a chat is for at this
        table is a secret somebody needs right now.
      */}
      {unreadChat > 0 && openChat !== undefined && (
        <button type="button" className="ds-strip mail live" onClick={openChat}>
          <b>💬 Нове повідомлення</b>
          <span>{unreadChat === 1 ? 'одне, непрочитане' : `непрочитаних: ${unreadChat}`}</span><i>›</i>
        </button>
      )}
    </div>
  );
}

const PHONE_TABS: [Exclude<PhoneView, 'combat'>, string][] = [
  ['sheet', 'Лист'], ['scene', 'Сцена'], ['items', 'Речі'], ['ship', 'Корабель'], ['handouts', 'Роздатки'],
  // The sixth (F-177), and the owner asked for it by name: the biography belongs on a tab
  // of its own and NOT on the main screen. The canon's five (section 6) is rewritten with
  // it, and the label is kept short so six still fit across a 360 px phone.
  ['about', 'Про себе'],
  // The seventh (F-187), the owner's order of 17.12: a chat is for secrets at the table,
  // and a secret has to be reachable from wherever the player is. Three letters, so the
  // row still fits; the canon says the eighth must replace a tab rather than join them.
  ['chat', 'Чат'],
];

/** Five tabs at the bottom, always in the same places (canon, section 6). */
export function PhoneTabs({
  view,
  choose,
  unread,
}: {
  view: PhoneView;
  choose: (view: PhoneView) => void;
  unread: number;
}): JSX.Element {
  return (
    <nav className="phone-tabs ds-glass" aria-label="Вкладки">
      {PHONE_TABS.map(([id, label]) => (
        <button key={id} type="button" className={view === id ? 'on' : undefined} aria-current={view === id ? 'page' : undefined} onClick={() => choose(id)}>
          {label}
          {id === 'handouts' && unread > 0 && <span className="badge">{unread}</span>}
        </button>
      ))}
    </nav>
  );
}

/**
 * What goes into one weapon's attack, part by part, for the player to add themselves
 * (F-120, ADR 0007): the ability, proficiency with the weapon, an effect by its source.
 * Straight from the engine's explanation of the number — never a sum. The damage bonus
 * is named after the ability when it is just that ability's modifier.
 */
export function attackHints(sheet: SheetSummary, index: number): { toHit: string[]; damage: string | null } {
  const parts = sheet.explain?.[`attack:${index}`]?.parts ?? [];
  const named = (label: string): string => label.replace(/^ефект:\s*/, '').replace(/\s+\d+$/, '');
  const toHit = parts.filter((p) => p.value !== 0 || /^(Сила|Спритність)/.test(p.label)).map((p) => `${named(p.label)} ${signed(p.value)}`);
  const attack = sheet.attacks[index];
  const bonus = attack === undefined ? null : /([+-])\s*(\d+)\s*$/.exec(attack.damageDice ?? attack.damage);
  let damage: string | null = null;
  if (bonus !== null && bonus !== undefined) {
    const value = Number(bonus[2]) * (bonus[1] === '-' ? -1 : 1);
    const ability = parts[0];
    damage = ability !== undefined && ability.value === value ? `${named(ability.label)} ${signed(value)}` : signed(value);
  }
  return { toHit, damage };
}

/** One weapon's hints in a line: what to add to the d20 and to the damage (F-120). */
function AttackHintLine({ sheet, index }: { sheet: SheetSummary; index: number }): JSX.Element {
  const h = attackHints(sheet, index);
  return (
    <small className="bonus-parts">
      до d20: {h.toHit.join(' · ')}
      {h.damage !== null && <> · до шкоди: {h.damage}</>}
    </small>
  );
}

/**
 * Powers and maneuvers on the sheet tab, outside a fight (F-182). A power is used over
 * dinner as often as in a fight, and until now the list of them lived on the "your turn"
 * screen alone — so out of combat the only way to pay for one was "+1" four times.
 *
 * Deliberately small: everything else a character can do out of combat — rage, fighting
 * styles, the rest of the actions — is F-174, and this panel is where it will grow.
 */
export function ActionsPanel({ sheet, state, party = [], use }: {
  sheet: SheetSummary;
  state: CharacterState;
  party?: string[];
  use?: (changes: CharacterState, note: string, base: CharacterState) => void;
}): JSX.Element | null {
  const term = useTerm();
  const things = (sheet.turnActions ?? []).filter((x) => x.kind !== 'weapon' && x.cost !== undefined);
  if (things.length === 0) return null;
  return (
    <section className="ds-panel actions-panel">
      <h2 className="ds-label">Сили й маневри</h2>
      <ul className="turn-actions">
        {things.map((x) => (
          <li key={`${x.kind}-${x.name}`} className="turn-action">
            <span className="what">
              <TermLink kind={x.kind === 'power' ? 'power' : 'maneuver'} english={x.name}>
                {term(x.kind === 'power' ? 'power' : 'maneuver', x.name)}
              </TermLink>
              <small> {x.detail}</small>
            </span>
            {use !== undefined && <SpendAction action={x} sheet={sheet} state={state} party={party} spend={use} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Spending a power, a technique or a maneuver in one press (F-182).
 *
 * The app always knew the price — the turn list prints it in words, the cost and the
 * level and the save DC — and the table still paid it with four presses of "+1" and a
 * correction from the GM:
 * sixteen seconds in the log of the first real game, for one power. Now the press pays
 * the price, writes the name into the log, and the undo takes back exactly that.
 *
 * A power used on somebody is one deed with two halves, and the halves used to be
 * written by two people on two screens — the GM gave Sandra her hit points back and
 * Alister's points never moved. Picking a target puts both halves in one line. How much
 * was healed the app still does not count: that is the GM's call (ADR 0007).
 */
export function SpendAction({ action, sheet, state, party = [], spend }: {
  action: TurnAction;
  sheet: SheetSummary;
  state: CharacterState;
  /** Who it can be used on, by slug — the party, so a power can name its target. */
  party?: string[];
  spend: (changes: CharacterState, note: string, base: CharacterState) => void;
}): JSX.Element | null {
  const [target, setTarget] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const cost = action.cost;
  if (cost === undefined) return null;
  const left = poolLeft(sheet, cost.pool, state);
  const press = (): void => {
    const done = spendFor(action, sheet, state, target === '' ? undefined : name(target));
    if (typeof done === 'string') {
      setProblem(done);
      return;
    }
    setProblem(null);
    spend(done.changes, done.note, done.base);
    setTarget('');
  };
  return (
    <span className="spend">
      {party.length > 0 && (
        <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={`На кого: ${action.name}`}>
          <option value="">на себе чи без цілі</option>
          {party.map((slug) => <option key={slug} value={slug}>на {name(slug)}</option>)}
        </select>
      )}
      <button type="button" onClick={press} disabled={cost.points > left}>
        {cost.points === 0 ? 'застосувати' : `застосувати · −${cost.points}`}
      </button>
      {cost.points > 0 && <small>лишилось {left}</small>}
      {problem !== null && <small className="refusal">{problem}</small>}
    </span>
  );
}

/**
 * One weapon's magazine (F-181): how many shots are left, a press for a shot and a press
 * to reload. The app counts and shows; the person presses (ADR 0007), because only they
 * know whether the trigger was actually pulled.
 *
 * Reloading spends a cell out of the pack and says which one on the button, so a guess
 * about which cell this weapon takes is a guess the player can see and refuse.
 */
export function Magazine({ row, state = {}, change, spendCell }: {
  row?: AmmoRow | undefined;
  state?: CharacterState;
  change?: ((changes: CharacterState, note: string, base?: CharacterState) => void) | undefined;
  /**
   * Spending the cell goes through "use item", not through a plain change: a player may
   * not write their own inventory (F-067, F-104), and the server rightly refuses it.
   */
  spendCell?: (item: string) => void;
}): JSX.Element | null {
  if (row === undefined) return null;
  const used = state.holotableAmmoUsed;
  const map = typeof used === 'object' && used !== null && !Array.isArray(used) ? used as Record<string, number> : {};
  // What was on the screen when the button was pressed, so two people shooting two
  // different weapons at once do not overwrite each other (F-045).
  const base: CharacterState = { holotableAmmoUsed: { ...map } };
  const spend = (): void => {
    change?.({ holotableAmmoUsed: { ...map, [row.weapon]: row.used + 1 } }, `постріл: ${row.weapon}`, base);
  };
  const reload = (): void => {
    const cell = row.cell;
    change?.({ holotableAmmoUsed: { ...map, [row.weapon]: 0 } },
      cell === null ? `перезарядив ${row.weapon}` : `перезарядив ${row.weapon}: ${cell.name}`, base);
    if (cell !== null) spendCell?.(cell.name);
  };
  return (
    <span className={row.left === 0 ? 'magazine empty' : 'magazine'}>
      <b>набої {row.left}</b>/{row.max}
      {row.left === 0 && <i>порожньо — перезарядься</i>}
      {change !== undefined && (
        <>
          <button type="button" disabled={row.left === 0} onClick={spend}>постріл</button>
          <button type="button" disabled={row.used === 0} onClick={reload}>
            {row.cell === null ? 'перезарядити' : `перезарядити · ${row.cell.name}`}
          </button>
        </>
      )}
      {change !== undefined && row.cell === null && row.used > 0 && <i>комірки в пакунку немає — лише лічильник</i>}
    </span>
  );
}

/**
 * The weapons on the phone's sheet tab (F-120): each with its dice and, part by part, what
 * the player adds. With the player counting there is no sum — they keep track themselves.
 */
export function WeaponsPanel({ sheet, counts, state = {}, inventory = [], change, spendCell }: {
  sheet: SheetSummary;
  counts: WhoCounts;
  /** For the magazines (F-181): how many shots are already out of each weapon. */
  state?: CharacterState;
  /** The pack, so a reload can spend a real cell and say which one (F-181). */
  inventory?: InventoryRow[];
  change?: (changes: CharacterState, note: string, base?: CharacterState) => void;
  spendCell?: (item: string) => void;
}): JSX.Element | null {
  const term = useTerm();
  if (sheet.attacks.length === 0) return null;
  const magazines = ammoOf(sheet.attacks, state.holotableAmmoUsed, inventory);
  return (
    <section className="ds-panel weapons-panel">
      <h2 className="ds-label">Зброя</h2>
      <ul className="weapons">
        {sheet.attacks.map((a, i) => (
          <li key={`${a.name}-${i}`}>
            <span className="what">
              <TermLink kind="weapon" english={a.name}>{term('weapon', a.name)}</TermLink>
              <small> d20 · шкода {diceOnly(a.damageDice ?? a.damage)} {term('damage', a.damageType ?? '')}</small>
              {counts === 'app' && <small> · разом {signed(a.toHit)}</small>}
            </span>
            <Magazine
              row={magazines.find((m) => m.weapon === a.name)}
              state={state}
              change={change}
              {...(spendCell === undefined ? {} : { spendCell })}
            />
            <AttackHintLine sheet={sheet} index={i} />
            <WeaponPartsLine parts={sheet.weaponParts?.find((w) => w.weapon === a.name)?.parts} />
          </li>
        ))}
      </ul>
      {counts === 'player' && <p className="hint">Це підказка, з чого складається кидок: суму рахуєш сам.</p>}
    </section>
  );
}

/** The modifier of an ability score, as the book has it. */
const modifierOf = (score: number): number => Math.floor((score - 10) / 2);

/**
 * Where an effect moved a score but not its modifier (F-118): Strength 10 → 11 keeps +0,
 * which by the book grows at 12. The book's modifier changes on even scores only,
 * so +1 to an even score shows nothing — the app says so rather than look broken.
 */
export function scoreNotes(sheet: SheetSummary): string[] {
  const notes: string[] = [];
  for (const [ability, score] of Object.entries(sheet.details.abilityScores)) {
    const added = (sheet.explain?.[`ability:${ability}`]?.parts ?? [])
      .filter((p) => p.label.startsWith(EFFECT_LABEL))
      .reduce((sum, p) => sum + p.value, 0);
    if (added === 0 || score === undefined || modifierOf(score) !== modifierOf(score - added)) continue;
    const next = added > 0 ? (score % 2 === 0 ? score + 2 : score + 1) : (score % 2 === 0 ? score - 1 : score - 2);
    notes.push(`${ABILITY_UK[ability] ?? ability} ${score - added} → ${score}: модифікатор той самий — за книгою він ${added > 0 ? 'росте' : 'падає'} на ${next}`);
  }
  return notes;
}

/** The six abilities, their modifiers and scores, and the saving throws (F-101). */
export function AbilitiesPanel({ sheet }: { sheet: SheetSummary }): JSX.Element {
  return (
    <section className="ds-panel">
      <h2 className="ds-label">Характеристики</h2>
      <div className="abilities-grid">
        {PHONE_ABILITIES.map(([ability, short]) => {
          // An effect on the score (F-103): the score before and after, lit.
          const parts = sheet.explain?.[`ability:${ability}`]?.parts ?? [];
          const added = parts.filter((p) => p.label.startsWith(EFFECT_LABEL)).reduce((sum, p) => sum + p.value, 0);
          const score = sheet.details.abilityScores[ability];
          const lit = effectSources(sheet, `ability:${ability}`);
          return (
            <Tip key={ability} className={lit.length > 0 ? 'ds-tile ability fx' : 'ds-tile ability'} text={lit.length > 0 ? fromEffects(lit) : undefined}>
              <small>{short}</small>
              <b className="ds-num">{signed(sheet.abilityModifiers[ability] ?? 0)}</b>
              <i>{score === undefined ? '' : added !== 0 ? `${score - added} → ${score}` : score}</i>
            </Tip>
          );
        })}
      </div>
      {scoreNotes(sheet).map((note) => <p key={note} className="score-note">{note}</p>)}
      <p className="save-line">
        <span className="ds-label">Сейви</span>{' '}
        {PHONE_ABILITIES.map(([ability, short]) => (
          <span key={ability} className={sheet.details.proficientSaves.includes(ability) ? 'save prof' : 'save'}>
            {short} {signed(sheet.savingThrows[ability] ?? 0)}
          </span>
        ))}
      </p>
    </section>
  );
}

/** What each level of skill proficiency is called on screen, in a word (F-173). */
const PROFICIENCY_MARK: Record<'Proficient' | 'Expertise', string> = {
  Proficient: 'володію',
  Expertise: 'експертиза',
};

/**
 * Skills, open (F-173). They used to be folded (F-101), and folded is where the owner
 * lost them: at the table on 13.12 the player read the sheet top to bottom, found no
 * skills, and could not tell whether he was allowed to help another player's check.
 * So: all eighteen without a press, and the two levels of proficiency named by a WORD,
 * because the only signal before was bold text — which said nothing, and said the same
 * for proficiency and for expertise.
 */
export function SkillsPanel({ sheet }: { sheet: SheetSummary }): JSX.Element {
  const term = useTerm();
  const help = useBriefs()[HELP_BRIEF_KEY];
  return (
    <section className="ds-panel skills">
      <h2 className="ds-label">Навички</h2>
      <ul className="skill-list">
        {sheet.skills.map((k) => (
          <li key={k.name} className={k.proficiency === 'none' ? 'skill' : k.proficiency === 'Expertise' ? 'skill exp' : 'skill prof'}>
            <span className="skill-name"><TermLink kind="skill" english={k.name}>{term('skill', k.name)}</TermLink></span>
            {k.proficiency !== 'none' && <em className="skill-mark">{PROFICIENCY_MARK[k.proficiency]}</em>}
            <b className="ds-num">{signed(k.modifier)}</b>
            {/* Advantage or disadvantage on the roll (F-200): the armour's, or an effect's. */}
            <RollMode mode={sheet.rollModes?.[`skill:${k.name}`]} why={sheet.rollModeWhy?.[`skill:${k.name}`]} />
          </li>
        ))}
      </ul>
      <p className="skill-legend">
        <b>володію (Proficient)</b> — бонус володіння вже в числі;{' '}
        <b>експертиза (Expertise)</b> — той самий бонус подвоєний. Допомогти іншому в
        перевірці можна там, де впорався б і сам{' '}
        <a
          className="ref-link"
          href={ruleUrl(HELP_RULE.key, HELP_RULE.anchor)}
          {...(help === undefined ? {} : { title: help })}
        >
          (що каже книга)
        </a>
        .
      </p>
    </section>
  );
}

/**
 * Everything the character can do that is not a weapon, a power or a maneuver (F-174):
 * the class and archetype features, the fighting styles and instincts written into the
 * sheet, with the book's own text — and, where the books count the uses, how many are
 * left and a press that spends one.
 *
 * Why it exists. The whole list lived in one place, `MyTurn`, which is drawn only during
 * a fight and only on the turn of the player it belongs to. Out of a fight — talking to
 * an NPC, the very thing the note was about — the player saw not one of their features.
 * Anam's rage sat in the data with the book's text and its effects, and was drawn on the
 * GM's card alone; the fighting styles came through the protocol as bare names and
 * reached paper only.
 *
 * What it does NOT do: apply anything. The press counts one use and writes the line;
 * what the feature does at the table is the table's business (ADR 0007), and the effects
 * are still put on by the GM (F-069).
 */
export function FeaturesPanel({ sheet, state, spend }: {
  sheet: SheetSummary;
  state: CharacterState;
  spend?: (changes: CharacterState, note: string, base: CharacterState) => void;
}): JSX.Element | null {
  const term = useTerm();
  const limited = sheet.limitedFeatures ?? [];
  const written = sheet.details.customFeatures ?? [];
  const effects = (sheet.featureEffects ?? []).filter((f) => !limited.some((l) => l.name === f.feature));
  if (limited.length + written.length + effects.length === 0) return null;
  const counted = (name: string): LimitedFeature | undefined => limited.find((f) => f.name === name);
  // A feature whose effects the GM puts on is counted there, in the press the table
  // already makes (F-069, F-174) — counting it here too would spend the rage twice.
  const byGm = (name: string): boolean => (sheet.featureEffects ?? []).some((f) => f.feature === name);
  return (
    <section className="ds-panel features-panel">
      <h2 className="ds-label">Що я вмію</h2>
      <ul className="feature-list">
        {limited.map((f) => (
          <li key={f.name} className="feature-row counted">
            <span className="what">
              <TermLink kind="feature" english={f.name}>{term('feature', f.name)}</TermLink>
              <small> — {f.from}</small>
            </span>
            <FeatureUses feature={f} state={state} {...(spend === undefined || byGm(f.name) ? {} : { spend })} />
            <p className="feature-text">{f.text}</p>
          </li>
        ))}
        {effects.map((f) => (
          <li key={f.feature} className="feature-row">
            <span className="what">
              <TermLink kind="feature" english={f.feature}>{term('feature', f.feature)}</TermLink>
              <small> — {f.from}</small>
            </span>
            <p className="feature-text">{f.sentence}</p>
          </li>
        ))}
        {written.filter((f) => counted(f.name) === undefined).map((f) => (
          <li key={f.name} className="feature-row">
            <span className="what">
              <TermLink kind="feature" english={f.name}>{term('feature', f.name)}</TermLink>
            </span>
            <p className="feature-text">{f.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many uses are left, and the press that spends one (F-174). */
export function FeatureUses({ feature, state, spend }: {
  feature: LimitedFeature;
  state: CharacterState;
  spend?: (changes: CharacterState, note: string, base: CharacterState) => void;
}): JSX.Element {
  const [problem, setProblem] = useState<string | null>(null);
  const left = usesLeft(feature, state);
  const press = (): void => {
    const done = spendFeature(feature, state);
    if (typeof done === 'string') {
      setProblem(done);
      return;
    }
    setProblem(null);
    spend?.(done.changes, done.note, done.base);
  };
  return (
    <span className="feature-uses">
      <b className={left === 0 ? 'ds-num empty' : 'ds-num'}>{left}</b>
      <small>
        з {feature.total} · повертаються після {feature.recharge === 'short-rest' ? 'короткого' : 'тривалого'} відпочинку
      </small>
      {spend !== undefined ? (
        <button type="button" className="ds-btn" disabled={left === 0} onClick={press}>використати</button>
      ) : (
        <small className="by-gm">рахується, коли майстер накладає</small>
      )}
      {problem !== null && <small className="problem">{problem}</small>}
    </span>
  );
}

/**
 * What one thing on the shelf can actually do (F-176).
 *
 * Before this there was one button, "use", on everything not equipped: a backpack, a
 * datapad, a canteen, a deck of cards. There was no way to put armour ON at all, and
 * anything worn was labelled "in hands" — for a uniform or a suit that is simply false.
 *
 * Now the thing itself says it: armour, clothing and anything that takes a slot are put
 * on and taken off, and say WHERE they are when worn; what the books consume is used; a
 * backpack gets no button, because there was never anything to press.
 */
export function ItemAction({ row, state, wear, use }: {
  row: InventoryRow;
  state: CharacterState;
  wear: (changes: CharacterState, note: string, base: CharacterState) => void;
  use: () => void;
}): JSX.Element | null {
  const worn = wornNow(row, state);
  if (row.kind === 'wear' || row.kind === 'hold') {
    const hand = row.kind === 'hold';
    return (
      <span className="item-wear">
        {worn && <small className="worn-where">{wornWhere(row.slot, row.kind)}</small>}
        <button
          type="button"
          onClick={() => {
            const done = setWorn(row, state, !worn);
            wear(done.changes, done.note, done.base);
          }}
        >
          {worn ? (hand ? 'прибрати' : 'зняти') : hand ? 'взяти в руки' : 'вдягнути'}
        </button>
      </span>
    );
  }
  if (row.kind === 'use') return <button type="button" onClick={use}>використати</button>;
  // Nothing to press: it is carried, and it can still be dropped (F-160).
  if (row.kind === 'none') return worn ? <small className="worn-where">{wornWhere(row.slot, row.kind)}</small> : null;
  // An older sheet that says nothing about the thing: as it was before (F-104).
  return worn ? <small className="worn-where">{wornWhere(row.slot, row.kind)}</small> : <button type="button" onClick={use}>використати</button>;
}

/** Numeric state fields, with the steps people actually use at the table. */
const STEPS: Array<{ field: 'hitPointsLost' | 'temporaryHitPoints' | 'forcePointsUsed' | 'techPointsUsed' | 'superiorityDiceUsed' | 'exhaustion'; steps: number[] }> = [
  { field: 'hitPointsLost', steps: [-5, -1, 1, 5] },
  { field: 'temporaryHitPoints', steps: [-1, 1] },
  { field: 'forcePointsUsed', steps: [-1, 1] },
  { field: 'techPointsUsed', steps: [-1, 1] },
  { field: 'superiorityDiceUsed', steps: [-1, 1] },
  { field: 'exhaustion', steps: [-1, 1] },
];

export function Managed({
  state,
  waiting = new Set(),
  sendChange,
  maxHitPoints,
  restTraits = [],
  choices = [],
}: {
  state: CharacterState;
  /** Fields with a change the server has not confirmed yet. */
  waiting?: Set<string>;
  sendChange: (changes: CharacterState) => void;
  /** Lost hit points stop here: below zero there is nothing (F-095). */
  maxHitPoints?: number;
  /** Features that change rests and exhaustion, shown under exhaustion (F-113). */
  restTraits?: { name: string; text: string }[];
  /** The book's conditions to put on, the same list the GM picks from (F-175). */
  choices?: string[];
}): JSX.Element {
  const term = useTerm();
  const conditions = (Array.isArray(state.conditions) ? state.conditions : []) as string[];
  // What is not on yet, from the book's list (F-175).
  const free = choices.filter((c) => !conditions.some((l) => l.toLowerCase() === c.toLowerCase()));

  return (
    <div className="managed">
      {STEPS.map(({ field, steps }) => {
        const now = typeof state[field] === 'number' ? (state[field] as number) : 0;
        const top = field === 'hitPointsLost' && maxHitPoints !== undefined ? maxHitPoints : Number.POSITIVE_INFINITY;
        return (
          <div key={field} className={`state-row${waiting.has(field) ? ' waiting' : ''}`}>
            <span className="label">{LABELS[field]}</span>
            <b className="value" title={waiting.has(field) ? 'ще не надіслано' : undefined}>{now}</b>
            <span className="buttons">
              {steps.map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={now + step < 0 || (step > 0 && now >= top)}
                  onClick={() => sendChange({ [field]: Math.min(top, Math.max(0, now + step)) })}
                >
                  {step > 0 ? `+${step}` : step}
                </button>
              ))}
            </span>
          </div>
        );
      })}

      <ExhaustionLine level={typeof state.exhaustion === 'number' ? state.exhaustion : 0} />
      <RestTraits traits={restTraits} />

      <div className="state-row">
        <span className="label">{LABELS.hasInspiration}</span>
        <b className="value">{state.hasInspiration === true ? 'так' : 'ні'}</b>
        {/* The GM gives inspiration; the phone can only spend it (F-097). */}
        {state.hasInspiration === true && (
          <span className="buttons">
            <button type="button" onClick={() => sendChange({ hasInspiration: false })}>
              використати натхнення
            </button>
          </span>
        )}
      </div>

      {/*
        Conditions (F-175). This used to be a free text field: nobody knew what could be
        typed into it, a misspelling made a condition the books do not have — and then
        neither the hint nor the effect line had anything to say about it — and the
        condition itself was a button that TOOK IT OFF, with nothing saying so. The GM's
        screen had this right all along, so the phone now shows the same thing: the
        book's list, the name as a link into the reference, a remove button of its own,
        and the line that says what the condition does.
      */}
      <div className="conditions-block">
        <span className="label">{LABELS.conditions}</span>
        <div className="chips">
          {conditions.length === 0 && <span className="empty">немає</span>}
          {conditions.map((u) => (
            <span key={u} className="chip-pair">
              <span className="cond">
                <TermLink kind="condition" english={u}>{term('condition', u)}</TermLink>
                <button
                  type="button"
                  title="зняти"
                  aria-label={`Зняти «${u}»`}
                  onClick={() => sendChange({ conditions: conditions.filter((i) => i !== u) })}
                >
                  ×
                </button>
              </span>
              <ConditionHelp name={u} />
              <ConditionEffect name={u} />
            </span>
          ))}
        </div>
        {free.length > 0 && (
          <select
            className="add-condition"
            value=""
            aria-label="Накласти умову"
            onChange={(ev) => {
              if (ev.target.value !== '') sendChange({ conditions: [...conditions, ev.target.value] });
            }}
          >
            <option value="">+ умова зі списку книги</option>
            {free.map((c) => (
              <option key={c} value={c}>
                {term('condition', c)}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

/**
 * Hit dice (F-044). The player spends one at the end of a short rest: rolls it by hand,
 * types what came up, and the app adds Constitution and heals. One message carries both
 * the spent die and the healed hit points, so the log never holds one without the other.
 */
export function HitDice({
  state,
  dice,
  constitutionModifier,
  counts = 'app',
  send,
  initiallyOpen,
}: {
  state: CharacterState;
  dice: { size: string; count: number }[];
  constitutionModifier: number;
  /** Who adds Constitution: the person or the app (F-064, ADR 0007). */
  counts?: WhoCounts;
  send: (changes: CharacterState, note?: string) => void;
  /** A die size whose form is open from the start — for a test that wants to see it. */
  initiallyOpen?: string;
}): JSX.Element {
  const [rolling, setRolling] = useState<string | null>(initiallyOpen ?? null);
  const [roll, setRoll] = useState('');
  const [healed, setHealed] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const counted = counts === 'player';

  const submit = (size: string, count: number): void => {
    if (counted && healed.trim() === '') {
      setProblem('впиши, скільки вилікував');
      return;
    }
    const result = spendHitDie(
      state, size, count, Number(roll), constitutionModifier,
      counted ? Number(healed) : undefined,
    );
    if (typeof result === 'string') {
      setProblem(result);
      return;
    }
    send(result.changes, result.note);
    setRolling(null);
    setRoll('');
    setHealed('');
    setProblem(null);
  };

  return (
    <div className="hit-dice">
      <h3>Кубики здоровʼя</h3>
      {dice.map(({ size, count }) => {
        const used = usedOf(state.hitDiceUsed, size);
        const left = Math.max(0, count - used);
        return (
          <div key={size} className="state-row">
            <span className="label">{size}</span>
            <b className="value">
              {left}
              <i>/{count}</i>
            </b>
            <span className="buttons">
              <button
                type="button"
                disabled={left === 0}
                onClick={() => {
                  setRolling(rolling === size ? null : size);
                  setProblem(null);
                }}
              >
                витратити
              </button>
            </span>
            {rolling === size && (
              <form
                className="add roll"
                // Our own check speaks Ukrainian and stays on screen; the browser's bubble does neither (F-110).
                noValidate
                onSubmit={(ev) => {
                  ev.preventDefault();
                  submit(size, count);
                }}
              >
                <span className="hint">
                  {rollHint(size, constitutionModifier, counted)}. За книгою модифікатор Статури додається завжди.
                </span>
                <label className="roll-field">
                  <span>{size} — що випало</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={Number(size.slice(1))}
                    value={roll}
                    onChange={(ev) => setRoll(ev.target.value)}
                    aria-label={`Що випало на ${size}`}
                    autoFocus
                  />
                </label>
                {counted && (
                  <label className="roll-field">
                    <span>{size} + модифікатор Статури — разом</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={healed}
                      onChange={(ev) => setHealed(ev.target.value)}
                      aria-label="Скільки вилікував"
                    />
                  </label>
                )}
                <button type="submit" aria-label="лікуватись">Відправити</button>
                {problem !== null && <span className="refusal">{problem}</span>}
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The "?" next to a condition: the rule's text on hover, the rule itself on tap. */
function ConditionHelp({ name }: { name: string }): JSX.Element {
  const brief = useBrief('condition', name);
  return (
    <a className="chip-help" href={termUrl('condition', name)} aria-label={`Що таке «${name}»`} {...(brief === undefined ? {} : { title: brief })}>
      ?
    </a>
  );
}

/**
 * The d20 input. The app never rolls: the die is thrown at the table and the person
 * types what came up. The same check runs here and on the server, so a refusal is seen
 * before the message leaves the phone.
 */
function RollInput({
  label,
  sum,
  submit,
  button = 'ініціатива',
}: {
  /** What the submit button says. */
  button?: string;
  label: string;
  /** The second field — the sum the person worked out themselves (ADR 0007). */
  sum: 'none' | 'optional' | 'required';
  submit: (roll: number, said?: number) => void;
}): JSX.Element {
  const [die, setDie] = useState('');
  const [total, setTotal] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="add roll"
      // Our own check speaks Ukrainian and stays on screen; the browser's bubble does neither (F-110).
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        const value = die.trim() === '' ? Number.NaN : Number(die);
        const trouble = checkInitiativeRoll(value);
        if (trouble !== null) {
          setProblem(trouble);
          return;
        }
        let said: number | undefined;
        if (sum !== 'none' && total.trim() !== '') {
          said = Number(total);
          const bad = checkDeclaredTotal(said);
          if (bad !== null) {
            setProblem(bad);
            return;
          }
        } else if (sum === 'required') {
          setProblem('впиши, скільки вийшло разом');
          return;
        }
        submit(value, said);
        setDie('');
        setTotal('');
        setProblem(null);
      }}
    >
      {/* Visible labels, not placeholders that vanish while typing (F-108). */}
      <label className="roll-field">
        <span>d{INITIATIVE_DIE} — що випало</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={INITIATIVE_DIE}
          value={die}
          onChange={(ev) => setDie(ev.target.value)}
          aria-label={label}
        />
      </label>
      {sum !== 'none' && (
        <label className="roll-field">
          <span>d{INITIATIVE_DIE} + модифікатор — разом</span>
          <input
            type="number"
            inputMode="numeric"
            value={total}
            onChange={(ev) => setTotal(ev.target.value)}
            aria-label="Скільки вийшло разом"
          />
        </label>
      )}
      <button type="submit" aria-label={button}>Відправити</button>
      {problem !== null && <span className="refusal">{problem}</span>}
    </form>
  );
}

/**
 * Conditions on someone, as the GM edits them (F-056): each a link into the reference
 * with the book's text on hover, a × to take it off, and the book's list to put one on.
 * The same for a party member and an enemy — the list goes wherever `set` sends it.
 */
export function Conditions({
  list,
  choices,
  set,
}: {
  list: string[];
  choices: string[];
  set: (list: string[]) => void;
}): JSX.Element {
  const term = useTerm();
  const free = choices.filter((c) => !list.some((l) => l.toLowerCase() === c.toLowerCase()));
  return (
    <div className="conditions-edit">
      {list.map((c) => (
        <span key={c} className="cond">
          <TermLink kind="condition" english={c}>{term('condition', c)}</TermLink>
          <button type="button" title="зняти" aria-label={`Зняти «${c}»`} onClick={() => set(list.filter((x) => x !== c))}>
            ×
          </button>
        </span>
      ))}
      {free.length > 0 && (
        <select
          value=""
          aria-label="Накласти умову"
          onChange={(e) => {
            if (e.target.value !== '') set([...list, e.target.value]);
          }}
        >
          <option value="">+ умова</option>
          {free.map((c) => (
            <option key={c} value={c}>
              {term('condition', c)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** What the current exhaustion level does — every effect up to it, from the book (F-056). */
/** On the phone after a rest (F-113): what it gave this character, or that nothing was due. */
export function RestNote({ rest, character }: { rest: RestedMessage | null; character: string }): JSX.Element | null {
  const line = rest?.lines[character];
  if (rest === null || line === undefined) return null;
  return (
    <p className="rest-note">
      {rest.kind === 'short' ? 'Короткий' : 'Довгий'} відпочинок: {line}
    </p>
  );
}

/** A feature that changes how a rest goes (F-113), with the sheet's own text. */
export function RestTraits({ traits }: { traits: { name: string; text: string }[] }): JSX.Element | null {
  if (traits.length === 0) return null;
  return (
    <>
      {traits.map((t) => (
        <p key={t.name} className="rest-trait">
          <b>{t.name}</b> — {t.text}
        </p>
      ))}
    </>
  );
}

export function ExhaustionLine({ level }: { level: number }): JSX.Element | null {
  const table = useContext(ExhaustionContext);
  if (level <= 0) return null;
  const effects = exhaustionEffects(table, level);
  return (
    <p className="exhaustion-line">
      <TermLink kind="condition" english="Exhaustion">Виснаження {level}</TermLink>
      {effects.length > 0 && <>: {effects.join('; ')}</>}
    </p>
  );
}

/** The first line of what a condition does — under the player's chip, so nobody has to ask. */
function ConditionEffect({ name }: { name: string }): JSX.Element | null {
  const brief = useBrief('condition', name);
  if (brief === undefined) return null;
  const first = (brief.split('\n')[0] ?? '').replace(/^•\s*/, '');
  return <small className="cond-effect">{first}</small>;
}

/** The companion of this character, if there is one, as props for its card and phone (F-039). */
export function companionOf(
  snapshot: { companions: Record<string, CompanionSummary>; companionStates: Record<string, CharacterState> },
  owner: string,
  send: (companion: string, changes: CharacterState) => void,
): { companion?: { summary: CompanionSummary; state: CharacterState; change: (changes: CharacterState) => void } } {
  const summary = Object.values(snapshot.companions).find((c) => c.owner === owner);
  if (summary === undefined) return {};
  return {
    companion: {
      summary,
      state: snapshot.companionStates[summary.slug] ?? {},
      change: (changes) => send(summary.slug, changes),
    },
  };
}

/**
 * A companion's hit points and numbers (F-039) — its own creature: "−5" here never
 * touches the owner. Shown on the owner's card in the GM's screen and on the owner's phone.
 */
export function CompanionBlock({
  summary,
  state,
  change,
}: {
  summary: CompanionSummary;
  state: CharacterState;
  change: (changes: CharacterState) => void;
}): JSX.Element {
  const lost = typeof state.hitPointsLost === 'number' ? state.hitPointsLost : 0;
  const left = Math.max(0, summary.maxHitPoints - lost);
  return (
    <div className="companion">
      <p>
        <b>{summary.name}</b> <small>компаньйон</small> · ХП <b className={left === 0 ? 'down' : undefined}>{left}</b>/{summary.maxHitPoints} · КБ {summary.armorClass} · ініц. {signed(summary.initiative)}
      </p>
      <span className="buttons">
        {[-5, -1, 1, 5].map((step) => (
          <button
            key={step}
            type="button"
            title={step < 0 ? `шкода ${-step}` : `лікування ${step}`}
            disabled={(step < 0 && left === 0) || (step > 0 && lost === 0)}
            onClick={() => change({ hitPointsLost: Math.min(summary.maxHitPoints, Math.max(0, lost - step)) })}
          >
            {step > 0 ? `+${step}` : step}
          </button>
        ))}
      </span>
      {summary.attacks.length > 0 && (
        <small className="companion-attacks">{summary.attacks.map((a) => `${a.name} ${signed(a.toHit)}, ${a.damage}`).join(' · ')}</small>
      )}
    </div>
  );
}

/**
 * ▲ advantage, ▼ disadvantage, ▲▼ both (they cancel out by the book). From active effects,
 * and since F-200 from the armour too — `why` says which, in words.
 */
export function RollMode({ mode, why = [] }: { mode: 'advantage' | 'disadvantage' | 'both' | undefined; why?: string[] | undefined }): JSX.Element | null {
  if (mode === undefined) return null;
  const [mark, words] =
    mode === 'advantage' ? ['▲', 'перевага'] : mode === 'disadvantage' ? ['▼', 'недолік'] : ['▲▼', 'і перевага, і недолік — гасять одне одного'];
  const text = why.length > 0 ? `${words} — ${why.join('; ')}` : mode === 'both' ? words : `${words} (ефект)`;
  return <Tip className={`roll-mode ${mode}`} text={text}>{mark}</Tip>;
}

/**
 * A feature's button in one line: its name once, what each effect gives, and until when
 * — once, when they all end alike.
 */
export function featureLabel(feature: FeatureEffectSummary, skill?: (english: string) => string): string {
  const what = (e: FeatureEffectSummary['effects'][number]): string =>
    `${effectTargetText(e.target, skill)} ${e.bonus !== undefined ? `${e.bonus > 0 ? '+' : ''}${e.bonus}` : e.mode === 'advantage' ? 'перевага' : 'недолік'}`;
  const ends = new Set(feature.effects.map((e) => untilText(e)));
  const [first] = feature.effects;
  if (ends.size === 1 && first !== undefined) return `${feature.feature}: ${feature.effects.map(what).join(', ')} · ${untilText(first)}`;
  return `${feature.feature}: ${feature.effects.map((e) => `${what(e)} · ${untilText(e)}`).join('; ')}`;
}

/**
 * A feature that gives an effect (F-069): one button with the number, the book's
 * sentence on hover, and — when allies get it too — ticks for who is close enough.
 * The app has no map; the GM looks at the table and ticks.
 */
export function FeatureButton({
  feature,
  allies,
  use,
  left,
  total,
}: {
  feature: FeatureEffectSummary;
  allies: string[];
  use: (allies: string[]) => void;
  /** Uses left and the book's number, when the books count this feature (F-174). */
  left?: number;
  total?: number;
}): JSX.Element {
  const term = useTerm();
  const skill = (x: string): string => term('skill', x);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const what = featureLabel(feature, skill);
  return (
    <div className="feature-effect">
      <button
        type="button"
        title={feature.sentence}
        onClick={() => (feature.allies ? setOpen(!open) : use([]))}
      >
        {what}
      </button>
      <small className="feature-from"> — {feature.from}</small>
      {left !== undefined && total !== undefined && (
        <small className={left === 0 ? 'feature-left empty' : 'feature-left'}> · лишилось {left} з {total}</small>
      )}
      {open && (
        <div className="feature-allies">
          <small>{feature.sentence}</small>
          <span>Хто поруч:</span>
          {allies.map((a) => (
            <label key={a}>
              <input
                type="checkbox"
                checked={picked.includes(a)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, a] : picked.filter((x) => x !== a))}
              />
              {name(a)}
            </label>
          ))}
          <button
            type="button"
            onClick={() => {
              use(picked);
              setOpen(false);
              setPicked([]);
            }}
          >
            накласти
          </button>
        </div>
      )}
    </div>
  );
}

const effectId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * What an effect may be put on for this character (F-083): the fixed targets, and then
 * the weapons this character carries, by name — so a sight goes onto the rifle rather
 * than onto every attack. Nothing is typed by hand, so no name can be misspelt.
 */
export function effectTargetOptions(weapons: { name: string }[]): string[] {
  return [...EFFECT_TARGETS, ...weapons.map((w) => weaponTarget(w.name))];
}

/**
 * Effects on a character (F-065): what is on them now, and — for the GM — a short form
 * to put one on: where it comes from, what it touches, by how much (or advantage /
 * disadvantage), and until when. Numbers it changes show up at once, with the effect
 * named in "where does this number come from".
 */
export function Effects({
  list,
  set,
  items = [],
  used,
  use,
  drop,
  spend = true,
  weapons = [],
  targets,
  scene = [],
}: {
  list: HolotableEffect[];
  set?: (list: HolotableEffect[]) => void;
  /** Homebrew items with effects (F-066). */
  items?: HomebrewItem[];
  /** How many of each are used up (F-067). */
  used?: StateValue;
  /** Use an item — or, for the GM, put its effects on without using one up (F-067). */
  use?: (item: HomebrewItem) => void;
  /** The player throws one of his items away (F-160). Absent — no button. */
  drop?: (item: HomebrewItem) => void;
  /** Whether `use` uses one up: on the player's phone it does, on the GM's card it does not. */
  spend?: boolean;
  /** This character's weapons, so an effect can go on one of them by name (F-083). */
  weapons?: { name: string }[];
  /**
   * The targets to offer instead of a character's own (F-084): an enemy has no sheet,
   * so only its saves, armour class, initiative and attacks are on the list.
   */
  targets?: string[];
  /**
   * What the scene puts on everyone right now (F-086): the weather. Shown beside the
   * character's own effects and taken off only by turning the weather off, so there is
   * no × on them.
   */
  scene?: HolotableEffect[];
}): JSX.Element | null {
  const term = useTerm();
  const skill = (x: string): string => term('skill', x);
  const weaponName = (x: string): string => term('weapon', x);
  const [open, setOpen] = useState(false);
  const options = targets ?? effectTargetOptions(weapons);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState(targets === undefined ? 'ability:Dexterity' : (targets[0] ?? 'armorClass'));
  const [kind, setKind] = useState<'bonus' | 'advantage' | 'disadvantage'>('bonus');
  const [bonus, setBonus] = useState('1');
  const [until, setUntil] = useState<HolotableEffect['until']>('fight');
  const [rounds, setRounds] = useState('1');
  const [problem, setProblem] = useState<string | null>(null);
  if (list.length === 0 && scene.length === 0 && set === undefined && items.length === 0) return null;
  // An item's effects are on when every one of them is: the button then says so.
  const isOn = (item: HomebrewItem): boolean => list.some((e) => e.source === item.name);
  // A consumable with none left leaves the list for a folded "used up" section (F-098);
  // an effect it put on is still shown below with the other effects.
  const gone = (item: HomebrewItem): boolean => item.consumable && itemsLeft(item, used) === 0;
  const spentItems = items.filter(gone);
  // A thing that is not used up but is no longer carried — thrown away or taken back
  // (F-160) — is simply not there: it was never "spent".
  const away = (item: HomebrewItem): boolean => !item.consumable && itemsLeft(item, used) === 0;
  const carried = items.filter((item) => !gone(item) && !away(item));
  return (
    <div className="effects">
      {carried.length > 0 && (
        <div className="homebrew-items">
          {carried.map((item) => (
            <span key={item.name} className="homebrew-item" title={item.effects.map((e) => effectText({ ...e, id: '', source: item.name }, skill, weaponName)).join('\n')}>
              {item.name}
              {item.consumable ? <small className="left"> лишилось {itemsLeft(item, used)}</small> : item.quantity !== 1 && <small> ×{item.quantity}</small>}
              {item.note !== '' && <small className="item-note"> — {item.note}</small>}
              {use !== undefined && item.effects.length > 0 && (
                <button type="button" disabled={isOn(item)} onClick={() => use(item)}>
                  {isOn(item) ? 'діє' : spend ? 'використати' : 'накласти'}
                </button>
              )}
              {drop !== undefined && <DropButton name={item.name} drop={() => drop(item)} />}
            </span>
          ))}
        </div>
      )}
      {spentItems.length > 0 && (
        <details className="spent">
          <summary>Витрачено · {spentItems.length}</summary>
          {spentItems.map((item) => (
            <span key={item.name} className="homebrew-item">
              {item.name}
              {item.note !== '' && <small className="item-note"> — {item.note}</small>}
            </span>
          ))}
        </details>
      )}
      {scene.map((e) => (
        <span key={e.id} className="effect scene" title="Ефект сцени: погода. Знімається, коли майстер перемкне погоду">
          {effectText(e, skill, weaponName)}
        </span>
      ))}
      {list.map((e) => (
        <span key={e.id} className="effect">
          {effectText(e, skill, weaponName)}
          {set !== undefined && (
            <button type="button" title="зняти" aria-label={`Зняти ефект ${e.source}`} onClick={() => set(list.filter((x) => x.id !== e.id))}>
              ×
            </button>
          )}
        </span>
      ))}
      {set !== undefined && !open && (
        <button type="button" className="effect-add" onClick={() => setOpen(true)}>
          + ефект
        </button>
      )}
      {set !== undefined && open && (
        <form
          className="effect-form"
          // Our own check speaks Ukrainian and stays on screen; the browser's bubble does neither (F-110).
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            const n = Number(bonus);
            if (source.trim() === '') {
              setProblem('звідки ефект? Наприклад, «Стимулятор»');
              return;
            }
            if (kind === 'bonus' && (!Number.isInteger(n) || n === 0 || Math.abs(n) > 20)) {
              setProblem('бонус — ціле число від −20 до 20, не нуль');
              return;
            }
            const r = Number(rounds);
            if (until === 'rounds' && (!Number.isInteger(r) || r < 1 || r > 100)) {
              setProblem('скільки раундів — ціле число від 1 до 100');
              return;
            }
            // In a fight, the server works out the round it ends at (F-067).
            const effect: HolotableEffect = {
              id: effectId(), source: source.trim(), target, until,
              ...(kind === 'bonus' ? { bonus: n } : { mode: kind }),
              ...(until === 'rounds' ? { rounds: r } : {}),
            };
            set([...list, effect]);
            setOpen(false);
            setSource('');
            setProblem(null);
          }}
        >
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="звідки: Стимулятор" aria-label="Звідки ефект" />
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="На що діє">
            {options.map((t) => (
              <option key={t} value={t}>{effectTargetText(t, skill, weaponName)}</option>
            ))}
          </select>
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Що дає">
            <option value="bonus">число</option>
            <option value="advantage">перевага</option>
            <option value="disadvantage">недолік</option>
          </select>
          {kind === 'bonus' && (
            <input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} aria-label="Бонус" />
          )}
          <select value={until} onChange={(e) => setUntil(e.target.value as HolotableEffect['until'])} aria-label="До коли">
            {(Object.keys(UNTIL_TEXT) as HolotableEffect['until'][]).map((u) => (
              <option key={u} value={u}>{UNTIL_TEXT[u]}</option>
            ))}
          </select>
          {until === 'rounds' && (
            <input type="number" value={rounds} onChange={(e) => setRounds(e.target.value)} aria-label="Скільки раундів" />
          )}
          <button type="submit">накласти</button>
          <button type="button" onClick={() => setOpen(false)}>скасувати</button>
          {problem !== null && <span className="refusal">{problem}</span>}
        </form>
      )}
    </div>
  );
}

/** How a fighter is named on screen: a party member by name, an enemy by creature and number. */
export function fighterName(fighter: Fighter, term: Term): string {
  if (fighter.kind !== 'enemy') return name(fighter.character);
  // An enemy ship (F-124) has no creature behind it: its name already carries its number.
  if (fighter.enemy?.ship !== undefined) return fighter.name;
  return `${term('monster', fighter.monster ?? fighter.name)} ${fighter.number ?? ''}`.trim();
}

/** Steps the GM uses on an enemy: damage on the left, healing on the right. */
const ENEMY_STEPS = [-10, -5, -1, 1, 5];

/**
 * A button that asks before it acts, on the page itself (F-100). The browser's own
 * dialog is easy to miss and some screens block it; this one cannot be.
 */
export function ConfirmButton({
  label,
  question,
  yes,
  onConfirm,
  initiallyAsking = false,
}: {
  label: string;
  question: string;
  yes: string;
  onConfirm: () => void;
  /** For a test that wants to see the question without a click. */
  initiallyAsking?: boolean;
}): JSX.Element {
  const [asking, setAsking] = useState(initiallyAsking);
  if (!asking) {
    return (
      <button type="button" className="confirm-start" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="confirm-ask" role="group" aria-label={question}>
      <span>{question}</span>
      <button
        type="button"
        className="danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {yes}
      </button>
      <button type="button" onClick={() => setAsking(false)}>ні</button>
    </span>
  );
}

/**
 * An enemy's numbers on the GM's line (F-055): AC, hit points with damage and healing,
 * the attacks with their text on hover. Straight from the bestiary — and only here:
 * a player's screen never receives them.
 */
function EnemyDetails({
  fighter,
  damage,
  remove,
  setConditions,
  setEffects,
  conditionChoices = [],
}: {
  fighter: Fighter;
  damage: (enemy: string, amount: number) => void;
  remove: (enemy: string) => void;
  setConditions?: (enemy: string, list: string[]) => void;
  /** Effects on this creature (F-084). Absent — they are only shown. */
  setEffects?: (enemy: string, list: HolotableEffect[]) => void;
  conditionChoices?: string[];
}): JSX.Element | null {
  const e = fighter.enemy;
  if (e === undefined) return null;
  const full = (ability: string): string =>
    ({ Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура', Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма' } as Record<string, string>)[ability] ?? ability;
  return (
    <div className="enemy">
      <span className={`enemy-hp${e.hp === 0 ? ' down' : e.hp * 2 <= e.maxHp ? ' low' : ''}`}>
        {e.ship !== undefined ? (
          // An enemy ship (F-124): shields go first, the hull is what keeps it flying.
          <>КБ <b>{e.ac}</b> · щити <b>{e.ship.shields}</b>/{e.ship.maxShields} · корпус <b>{e.hp}</b>/{e.maxHp}</>
        ) : (
          <>
            {e.challenge !== '' && <>CR <b>{e.challenge}</b> · </>}
            КБ <b>{e.ac}</b> · ХП <b>{e.hp}</b>/{e.maxHp}
            <Tip className="hp-from" text={e.hpFrom === 'gm' ? 'ХП кинув майстер' : `середнє з книги; кидок: ${e.hpRoll}`}>
              {e.hpFrom === 'gm' ? ' кинуто' : ' сер.'}
            </Tip>
          </>
        )}
      </span>
      <span className="buttons">
        {ENEMY_STEPS.map((step) => (
          <button
            key={step}
            type="button"
            title={step < 0 ? `шкода ${-step}` : `лікування ${step}`}
            disabled={(step < 0 && e.hp === 0) || (step > 0 && e.hp === e.maxHp)}
            onClick={() => damage(fighter.id, -step)}
          >
            {step > 0 ? `+${step}` : step}
          </button>
        ))}
      </span>
      {/* Its own button, apart from the damage ones, and asked on the page (F-100). */}
      <ConfirmButton
        label="прибрати з бою"
        question={`Прибрати з бою: ${fighter.name}?`}
        yes="так, прибрати"
        onConfirm={() => remove(fighter.id)}
      />
      {setConditions !== undefined && (
        <Conditions list={fighter.conditions ?? []} choices={conditionChoices} set={(list) => setConditions(fighter.id, list)} />
      )}
      {/* The six saves (F-084). Bold is the bestiary's own number; the rest is just the
          ability modifier, which is what the books mean when they say nothing. */}
      <span className="enemy-saves">
        Сейви:
        {e.saves.map((save) => (
          <Tip
            key={save.ability}
            {...(save.book ? { className: 'book' } : {})}
            text={`${full(save.ability)}${save.book ? ' — з бестіарію' : ' — модифікатор характеристики, бестіарій сейва не дає'}${save.effect === 0 ? '' : ` · ефект ${signed(save.effect)}`}`}
          >
            {(ABILITY_SHORT.find((a) => a.key === save.ability)?.label ?? save.ability)} {signed(save.modifier)}
            {save.unclear === true && <b title="у бестіарії сейв названий, але число не приїхало — узято модифікатор характеристики">?</b>}
            <RollMode mode={save.mode} />
          </Tip>
        ))}
        {e.initiativeMode !== undefined && (
          <span className="enemy-init-mode">ініціатива<RollMode mode={e.initiativeMode} /></span>
        )}
      </span>
      {e.attacks.length > 0 && (
        <span className="enemy-attacks">
          Атаки:
          {e.attacks.map((a) => (
            <Tip key={a.name} text={a.text}>
              {a.name} {signed(a.toHit)}
              <RollMode mode={a.mode} />
            </Tip>
          ))}
        </span>
      )}
      {/* Everything the creature has that is not an attack (F-172): the shield, the ball
          form, the multiattack. Apart from the attacks, so neither is hunted in the other;
          the book's text stays a tip, so the card does not swell. */}
      {e.features.length > 0 && (
        <span className="enemy-features">
          Особливості:
          {e.features.map((f) => (
            <Tip key={f.name} text={f.text === '' ? 'бестіарій опису не дає' : f.text}>{f.name}</Tip>
          ))}
        </span>
      )}
      {e.notes.length > 0 && (
        <span className="enemy-notes">
          {e.notes.map((note) => (
            <span key={note.label}><i>{note.label}</i> {note.value}</span>
          ))}
        </span>
      )}
      <Effects
        list={e.effects}
        targets={ENEMY_EFFECT_TARGETS}
        {...(setEffects === undefined ? {} : { set: (list: HolotableEffect[]) => setEffects(fighter.id, list) })}
      />
    </div>
  );
}

/**
 * Bringing creatures in from the bestiary (F-055): find one, say how many, and either
 * leave hit points to the book's average or type what the dice gave — the app never
 * rolls them.
 */
/** A creature the search found: its key, its name, and how hard it is (F-171). */
export interface EnemyHit {
  key: string;
  name: string;
  line?: string;
  /** F-188: where the row came from. The book says nothing; his own rows say so. */
  from?: 'сюжет' | 'хомбрю';
  /** F-188: his own numbers, for a row out of a story block. */
  own?: StoryStatblock;
  /** F-188: which of his files it stands in. */
  file?: string;
}

/**
 * His own creatures out of the story blocks, as search rows (F-188). The owner's note:
 * "the list of NPCs/ships/items must fill up with homebrew". The bestiary knows nothing of
 * a creature he invented, and until now neither did the search — so starting that fight by
 * hand meant typing its numbers again every time.
 */
export function ownEnemyHits(sources: StorySource[], q: string): EnemyHit[] {
  const wanted = q.trim().toLowerCase();
  if (wanted.length < 2) return [];
  const out: EnemyHit[] = [];
  const seen = new Set<string>();
  for (const { file, row } of sources) {
    if (row.kind !== 'enemy' || row.own === undefined) continue;
    const key = storyEnemySlug(row.own.name);
    if (seen.has(key) || !row.own.name.toLowerCase().includes(wanted)) continue;
    seen.add(key);
    const numbers = [
      row.own.challenge === undefined ? null : row.own.challenge,
      row.own.ac === undefined ? 'КБ —' : `КБ ${String(row.own.ac)}`,
      row.own.hp === undefined ? 'ХП —' : `ХП ${String(row.own.hp)}`,
    ].filter((x) => x !== null).join(' · ');
    out.push({ key, name: row.own.name, line: numbers, from: 'сюжет', own: row.own, file });
  }
  return out;
}

/**
 * What the search offers (F-171). The owner's note: "the search shows NPCs that match the
 * name but not their stats, so how hard the NPC is is anything but clear". The numbers
 * were in the archive the whole time — the search simply did not carry them out.
 */
export function EnemyHits({ hits, pick }: { hits: EnemyHit[]; pick: (hit: EnemyHit) => void }): JSX.Element {
  const term = useTerm();
  return (
    <ul className="enemy-hits">
      {hits.map((h) => (
        <li key={h.key}>
          <button type="button" onClick={() => pick(h)}>
            <b>{term('monster', h.name)}</b>
            {h.line !== undefined && <small className="enemy-stats">{h.line}</small>}
            {/* Where the row came from (F-188), in the row itself: the book's creatures and
                his own must never look alike in a list he picks a fight from. */}
            <small className="enemy-from">
              {h.from === undefined ? 'з бестіарію' : h.from === 'хомбрю' ? 'хомбрю' : `із сюжету${h.file === undefined ? '' : ` · ${h.file}`}`}
            </small>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function AddEnemies({ add, initialOwn }: {
  add: (monster: string, count: number, hp?: number, own?: StoryStatblock) => void;
  /** His own creatures, given at once — for a test; otherwise fetched. */
  initialOwn?: StorySource[];
}): JSX.Element {
  const term = useTerm();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<EnemyHit[]>([]);
  const [own, setOwn] = useState<StorySource[]>(initialOwn ?? []);
  const [picked, setPicked] = useState<EnemyHit | null>(null);
  const [count, setCount] = useState('1');
  const [hp, setHp] = useState('');
  const [ac, setAc] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // His own statblocks come from the story folder, which is served to this computer only
  // (F-161): the phones cannot reach that address at all, so nothing of the story leaks
  // by this list existing. Asked once per opening of the panel; the server caches by mtime.
  useEffect(() => {
    if (initialOwn !== undefined) return;
    fetch('/api/story/own')
      .then((r) => r.json() as Promise<{ sources?: StorySource[] }>)
      .then((got) => setOwn(got.sources ?? []))
      .catch(() => setOwn([]));
  }, [initialOwn]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/search?type=monster&q=${encodeURIComponent(q)}`)
        .then((r) => r.json() as Promise<EnemyHit[]>)
        .then((found) => setHits(found.slice(0, 8)))
        .catch(() => setHits([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [q]);

  // His own first, always: they are few, and a bestiary full of "Guard" must not push the
  // one creature he wrote off the list — the same rule the things search follows (F-158).
  const shown = [...ownEnemyHits(own, q), ...hits].slice(0, 10);

  return (
    <div className="add-enemies">
      <label className="roll-field enemy-search">
        <span>Хто — з бестіарію англійською або свій зі сюжету</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPicked(null);
          }}
          placeholder="pirate, droid, Страж…"
          aria-label="Пошук ворога в бестіарії та в сюжеті"
        />
      </label>
      {picked === null && q.trim().length < 2 && <p className="hint">Почни писати — від дві літери зʼявляться підказки.</p>}
      {picked === null && q.trim().length >= 2 && shown.length === 0 && <p className="hint">Нічого не знайшлося — спробуй інакше.</p>}
      {picked === null ? (
        shown.length > 0 && <EnemyHits hits={shown} pick={(hit) => {
          setPicked(hit);
          // His own numbers are offered as they stand, and he may still change them.
          setAc(hit.own?.ac === undefined ? '' : String(hit.own.ac));
          setHp(hit.own?.hp === undefined ? '' : String(hit.own.hp));
        }} />
      ) : (
        <form
          className="add"
          // Our own check speaks Ukrainian and stays on screen; the browser's bubble does neither (F-110).
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            const n = Number(count);
            const rolled = hp.trim() === '' ? undefined : Number(hp);
            if (!Number.isInteger(n) || n < 1 || n > 20) {
              setProblem('скільки — від 1 до 20');
              return;
            }
            if (rolled !== undefined && (!Number.isInteger(rolled) || rolled < 1)) {
              setProblem('ХП — ціле число від 1, або порожньо');
              return;
            }
            // His own creature (F-188): the numbers in the fields are the numbers that go
            // in, and nothing is invented — a missing one is refused by name, not filled.
            if (picked.own !== undefined) {
              const saidAc = Number(ac);
              if (!Number.isInteger(saidAc) || saidAc < 1) {
                setProblem('КБ — ціле число від 1: у сюжеті його немає');
                return;
              }
              if (rolled === undefined) {
                setProblem('ХП — ціле число від 1: у сюжеті їх немає');
                return;
              }
              add(picked.name, n, undefined, { ...picked.own, ac: saidAc, hp: rolled });
            } else add(picked.key, n, rolled);
            setQ('');
            setPicked(null);
            setCount('1');
            setHp('');
            setAc('');
            setProblem(null);
          }}
        >
          <b className="picked">{picked.own === undefined ? term('monster', picked.name) : picked.name}</b>
          {picked.line !== undefined && <small className="enemy-stats">{picked.line}</small>}
          {picked.own !== undefined && (
            <small className="enemy-from">із сюжету{picked.file === undefined ? '' : ` · ${picked.file}`} — числа власника, не з книги</small>
          )}
          <label className="roll-field">
            <span>Скільки</span>
            <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(e.target.value)} aria-label="Скільки" />
          </label>
          {picked.own !== undefined && (
            <label className="roll-field">
              <span>КБ</span>
              <input
                type="number" min={1} max={40} value={ac}
                onChange={(e) => setAc(e.target.value)}
                aria-label="КБ кожного"
              />
            </label>
          )}
          <label className="roll-field">
            <span>ХП кожного</span>
            <input
              type="number"
              min={1}
              value={hp}
              onChange={(e) => setHp(e.target.value)}
              placeholder={picked.own === undefined ? 'середнє' : 'з сюжету'}
              aria-label="ХП кожного (порожньо — середнє з книги)"
            />
          </label>
          <button type="submit">Додати в бій</button>
          {problem !== null && <span className="refusal">{problem}</span>}
        </form>
      )}
    </div>
  );
}

/** One line of the turn order: who, what they rolled, and whether it is their turn. */
/** What one press of the trail writes down (F-183). The app never guesses these. */
export const TURN_NOTES = ['атакував', 'застосував силу', 'нічого'] as const;

/**
 * Whether anything was written down on this fighter's turn, and a way to say what was
 * (F-183). Eleven of the twelve turns of the first real fight left no trace at all: the
 * table says what it does out loud, and the app must not invent a roll or a damage for
 * it (ADR 0007). What it can do is show the gap and take the GM's own words.
 */
export function TurnTrail({ fighter, combat, events = [], note }: {
  fighter: Fighter;
  combat: CombatState;
  events?: { at: number; character?: string }[];
  note?: (turn: string, round: number, what: string) => void;
}): JSX.Element | null {
  const round = combat.round;
  const said = (combat.noted ?? {})[turnKey(round, fighter.id)];
  const started = (combat.turns ?? []).some((t) => t.id === fighter.id && t.round === round);
  if (!started) return null;
  if (said !== undefined) {
    return (
      <span className="turn-trail said">
        {said}
        {note !== undefined && (
          <button type="button" onClick={() => note(fighter.id, round, '')}>прибрати</button>
        )}
      </span>
    );
  }
  if (!emptyTurn(combat, fighter, round, events)) return null;
  return (
    <span className="turn-trail empty">
      нічого не записано
      {note !== undefined && TURN_NOTES.map((what) => (
        <button key={what} type="button" onClick={() => note(fighter.id, round, what)}>{what}</button>
      ))}
    </span>
  );
}

function OrderRow({
  fighter,
  current,
  roll,
  damage,
  remove,
  setConditions,
  setEffects,
  conditionChoices,
  combat,
  events = [],
  note,
}: {
  fighter: Fighter;
  current: boolean;
  roll: (character: string, value: number, said?: number) => void;
  damage?: (enemy: string, amount: number) => void;
  remove?: (enemy: string) => void;
  setConditions?: (enemy: string, list: string[]) => void;
  setEffects?: (enemy: string, list: HolotableEffect[]) => void;
  conditionChoices?: string[];
  /** The fight itself and what happened in it, for the empty-turn line (F-183). */
  combat?: CombatState;
  events?: { at: number; character?: string }[];
  note?: (turn: string, round: number, what: string) => void;
}): JSX.Element {
  const term = useTerm();
  const who = fighterName(fighter, term);
  const enemy = fighter.kind === 'enemy';
  // The GM corrects a rolled initiative (F-099): another roll for the same fighter
  // replaces the first one in the log. Nothing is changed by the app on its own.
  const [fixing, setFixing] = useState(false);
  const whom = enemy ? fighter.id : fighter.character;
  return (
    <li
      className={
        `${current ? 'now' : ''}${fighter.total === null ? ' unrolled' : ''}${enemy ? ' foe' : ''}${fighter.status === 'знешкоджений' ? ' down' : ''}`.trim() ||
        undefined
      }
    >
      <span className="who">
        {enemy && fighter.enemy !== undefined ? <TermLink kind="monster" english={fighter.monster ?? ''}>{who}</TermLink> : who}
      </span>
      {combat !== undefined && !enemy && <TurnTrail fighter={fighter} combat={combat} events={events} {...(note === undefined ? {} : { note })} />}
      {fighter.roll === null ? (
        <RollInput
          label={`Кидок ініціативи за ${who}`}
          sum={fighter.counts === 'player' ? 'optional' : 'none'}
          submit={(value, said) => roll(enemy ? fighter.id : fighter.character, value, said)}
        />
      ) : fighter.said === null ? (
        <span className="total">
          <b>{fighter.total}</b>
          <small>
            {fighter.roll} {signed(fighter.modifier)}
          </small>
        </span>
      ) : (
        <span className={fighter.said === fighter.total ? 'total' : 'total differs'}>
          <b>{fighter.said}</b>
          <small title="Число гравця, а поруч — те, що виходить за листом">
            {fighter.said === fighter.total ? '' : '≠ '}лист: {fighter.total} ({fighter.roll} {signed(fighter.modifier)})
          </small>
        </span>
      )}
      {fighter.roll !== null && !fixing && (
        <span className="fix">
          {fighter.said !== null && fighter.said !== fighter.total && fighter.total !== null && (
            <button type="button" onClick={() => roll(whom, fighter.roll as number)}>
              взяти за листом: {fighter.total}
            </button>
          )}
          <button type="button" onClick={() => setFixing(true)}>змінити</button>
        </span>
      )}
      {fighter.roll !== null && fixing && (
        <RollInput
          label={`Нова ініціатива за ${who}`}
          sum={fighter.counts === 'player' && !enemy ? 'optional' : 'none'}
          button="замінити"
          submit={(value, said) => {
            roll(whom, value, said);
            setFixing(false);
          }}
        />
      )}
      {current && <i className="mark">← хід</i>}
      {skipsTurn(fighter) && <small className="skips">пропускає хід</small>}
      {fighter.companion !== undefined && (
        <span className="with-companion">
          + {fighter.companion.name}:{' '}
          {fighter.companion.roll === null ? (
            <RollInput
              label={`Кидок ініціативи за ${fighter.companion.name}`}
              sum="none"
              submit={(value) => roll(fighter.companion?.id ?? '', value)}
            />
          ) : (
            <>
              <b>{fighter.companion.said ?? fighter.companion.total}</b>
              <small> ({fighter.companion.roll} {signed(fighter.companion.modifier)}) · </small>
              <b className="together">разом на меншому: {initiativeOf(fighter)}</b>
            </>
          )}
        </span>
      )}
      {enemy && damage !== undefined && remove !== undefined && (
        <EnemyDetails
          fighter={fighter}
          damage={damage}
          remove={remove}
          {...(setConditions === undefined ? {} : { setConditions })}
          {...(setEffects === undefined ? {} : { setEffects })}
          {...(conditionChoices === undefined ? {} : { conditionChoices })}
        />
      )}
    </li>
  );
}

/**
 * Ending the fight (F-059). The books do not say which conditions last only "until the
 * end of the fight", so the GM ticks them one by one — nothing is taken off by itself.
 * A short rest sits right here, because that is what usually comes next.
 */
export function EndPanel({
  party,
  end,
  cancel,
  rest,
}: {
  party: Record<string, CharacterState>;
  end: (clear: { character: string; condition: string }[]) => void;
  cancel: () => void;
  rest?: (kind: 'short' | 'long') => void;
}): JSX.Element {
  const term = useTerm();
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const offered = Object.entries(party).flatMap(([character, s]) =>
    ((Array.isArray(s.conditions) ? s.conditions : []) as string[]).map((condition) => ({ character, condition, id: `${character}\u0000${condition}` })),
  );
  return (
    <div className="end-panel">
      <p>
        <b>Кінець бою.</b> Черга зникне, ХП і пули лишаться як є.
      </p>
      {offered.length === 0 ? (
        <p className="hint">Умов на партії немає.</p>
      ) : (
        <>
          <p className="hint">Які умови зняти разом із кінцем бою? Решта лишиться.</p>
          <ul className="end-conditions">
            {offered.map((o) => (
              <li key={o.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={ticked.has(o.id)}
                    onChange={(e) => {
                      const next = new Set(ticked);
                      if (e.target.checked) next.add(o.id);
                      else next.delete(o.id);
                      setTicked(next);
                    }}
                  />{' '}
                  {name(o.character)} — {term('condition', o.condition)}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="buttons">
        <button type="button" onClick={() => end(offered.filter((o) => ticked.has(o.id)).map(({ character, condition }) => ({ character, condition })))}>
          Закінчити бій
          <small>{ticked.size === 0 ? 'умови лишаються' : `зняти умов: ${ticked.size}`}</small>
        </button>
        {rest !== undefined && (
          <button type="button" onClick={() => rest('short')}>
            Короткий відпочинок
            <small>можна й після кінця бою</small>
          </button>
        )}
        <button type="button" onClick={cancel}>
          Скасувати
          <small>бій триває</small>
        </button>
      </div>
    </div>
  );
}

/** A fight's summary in one line, for the feed (F-059). */
export function fightText(f: FightSummary): string {
  const rounds = `${f.rounds} ${f.rounds === 1 ? 'раунд' : f.rounds < 5 ? 'раунди' : 'раундів'}`;
  const people = f.party
    .filter((p) => p.lost > 0 || p.healed > 0 || p.fell)
    .map((p) => `${name(p.character)}${p.lost > 0 ? ` −${p.lost}` : ''}${p.healed > 0 ? ` +${p.healed}` : ''}${p.fell ? ' (падав)' : ''}`);
  const foes = f.enemies.map((e) => `${e.name}${e.count > 1 ? ` ×${e.count}` : ''}`);
  return [
    `Бій завершено · ${rounds}`,
    people.length === 0 ? 'ХП ніхто не втратив' : people.join(', '),
    ...(foes.length === 0 ? [] : [`вороги: ${foes.join(', ')}`]),
  ].join(' · ');
}

/**
 * The fight on the GM's screen (F-054): the turn order, whose turn it is, which round.
 *
 * What the app does here is the arithmetic and the bookkeeping — it adds the modifier
 * from the sheet, sorts the queue and counts the rounds. What it does not do is roll:
 * every number in this list came out of someone's hand. Equal totals are settled by
 * Dexterity, so the order is the same on every screen and after every restart.
 */
export function CombatBoard({
  combat,
  start,
  roll,
  move,
  end,
  addEnemies,
  damageEnemy,
  removeEnemy,
  setEnemyConditions,
  setEnemyEffects,
  conditionChoices,
  party,
  rest,
  throwDone,
  generate,
  proposal,
  events = [],
  note,
}: {
  combat: CombatState | null;
  start: (space?: boolean) => void;
  /** The log as the GM already has it, to see which turns left a trace (F-183). */
  events?: { at: number; character?: string }[];
  /** Writing down what happened on a turn, after the fact (F-183). GM only. */
  note?: (turn: string, round: number, what: string) => void;
  roll: (character: string, value: number, said?: number) => void;
  move: (direction: 'next' | 'back') => void;
  end: (clear?: { character: string; condition: string }[]) => void;
  /** The party's state — to offer their conditions for taking off at the end (F-059). */
  party?: Record<string, CharacterState>;
  /** A rest, right next to the end of the fight. */
  rest?: (kind: 'short' | 'long') => void;
  /** Enemies from the bestiary (F-055). Without them the board is the party's only. */
  addEnemies?: (monster: string, count: number, hp?: number) => void;
  damageEnemy?: (enemy: string, amount: number) => void;
  removeEnemy?: (enemy: string) => void;
  /** Conditions on enemies (F-056). */
  setEnemyConditions?: (enemy: string, list: string[]) => void;
  /** Effects on enemies (F-084): a number or advantage/disadvantage, with a duration. */
  setEnemyEffects?: (enemy: string, list: HolotableEffect[]) => void;
  conditionChoices?: string[];
  /** The GM is done with the throw on the table (F-149). */
  throwDone?: () => void;
  /** Ask for enemies that fit a fight of this difficulty (F-079). */
  generate?: (difficulty: string, options?: { seed?: number; theme?: string; goal?: string; challenge?: boolean }) => void;
  /** What the server proposed last time, with the budget it came from. */
  proposal?: EncounterProposal | null;
}): JSX.Element {
  const term = useTerm();
  const [ending, setEnding] = useState(false);
  if (combat === null) {
    return (
      <section className="combat">
        <h2>Бій</h2>
        {/* Two kinds of fight (F-123): the party on foot, or the crew on the ship. */}
        <div className="buttons">
          <button type="button" className="next-turn" onClick={() => start(false)}>
            Почати наземний бій
            <small>партія стає в чергу; далі кожен кидає d20 і вписує, що випало</small>
          </button>
          <button type="button" onClick={() => start(true)}>
            Почати космічний бій
            <small>екіпаж за станціями; корабель ходить на найнижчій ініціативі; далі — вкладка «Корабель»</small>
          </button>
        </div>
      </section>
    );
  }
  const waiting = combat.order.filter((f) => f.total === null);
  const acting = combat.order.find((f) => f.id === combat.turn) ?? null;
  // Three zones (F-109): the queue with its big "next turn" on top, then who acts now,
  // then adding an enemy. Each hint lives in its own zone, so nothing runs together.
  return (
    <section className="combat on">
      <div className="combat-zones">
        <div className="combat-queue">
          <header className="queue-head">
            <h2>
              Черга <small>· раунд {combat.round}</small>
            </h2>
            <button type="button" className="next-turn" onClick={() => move('next')}>
              Наступний хід
              <small>після останнього — новий раунд</small>
            </button>
            <button type="button" className="step-back" onClick={() => move('back')}>
              Крок назад
              <small>якщо натиснув зарано</small>
            </button>
          </header>
          {waiting.length > 0 && (
            <p className="hint waiting-line">
              Чекаю кидок: {waiting.map((f) => fighterName(f, term)).join(', ')}. Хто не кинув — чергу пропускає;
              впиши за нього сам, якщо його немає за столом.
            </p>
          )}
          <ol className="order">
            {combat.order.map((f) => (
              <OrderRow
                key={f.id}
                fighter={f}
                current={f.id === combat.turn}
                roll={roll}
                combat={combat}
                events={events}
                {...(note === undefined ? {} : { note })}
                {...(damageEnemy === undefined ? {} : { damage: damageEnemy })}
                {...(removeEnemy === undefined ? {} : { remove: removeEnemy })}
                {...(setEnemyConditions === undefined ? {} : { setConditions: setEnemyConditions })}
                {...(setEnemyEffects === undefined ? {} : { setEffects: setEnemyEffects })}
                {...(conditionChoices === undefined ? {} : { conditionChoices })}
              />
            ))}
          </ol>
          {combat.lastAttack !== undefined && <LastAttackLine attack={combat.lastAttack} />}
          {combat.lastThrow !== undefined && (
            <ThrowLine
              thrown={combat.lastThrow}
              enemies={combat.order.filter((fighter) => fighter.kind === 'enemy')}
              {...(damageEnemy === undefined ? {} : { damage: damageEnemy })}
              {...(throwDone === undefined ? {} : { done: throwDone })}
            />
          )}
          <div className="buttons combat-end">
            <button type="button" onClick={() => setEnding(true)}>
              Завершити бій
              <small>черга зникає; ХП і пули лишаються; умови — на твій вибір</small>
            </button>
          </div>
          {ending && (
            <EndPanel
              party={party ?? {}}
              end={(clear) => {
                setEnding(false);
                end(clear);
              }}
              cancel={() => setEnding(false)}
              {...(rest === undefined ? {} : { rest })}
            />
          )}
        </div>
        <div className="combat-side">
          <div className="combat-now">
            <h3>Зараз ходить</h3>
            <ActingCard fighter={acting} />
          </div>
          {addEnemies !== undefined && (
            <div className="combat-add">
              <h3>{combat.space === true ? 'Ворожі кораблі' : 'Додати ворога'}</h3>
              {combat.space === true
                ? <p className="hint">У космічному бою вороги — кораблі: додаєш їх на вкладці «Корабель», там і шкода їм.</p>
                : <AddEnemies add={addEnemies} />}
            </div>
          )}
          {addEnemies !== undefined && generate !== undefined && combat.space !== true && (
            <Generator generate={generate} proposal={proposal ?? null} add={addEnemies} />
          )}
        </div>
      </div>
    </section>
  );
}

/** The four difficulties, in the words the GM reads. A test holds them to the engine's. */
const DIFFICULTY_WORDS: { key: string; word: string; hint: string }[] = [
  { key: 'warmup', word: 'Розминка', hint: 'два раунди, 15% здоровʼя' },
  { key: 'normal', word: 'Нормальний', hint: 'три раунди, 30% здоровʼя' },
  { key: 'hard', word: 'Важкий', hint: 'чотири раунди, половина здоровʼя' },
  { key: 'deadly', word: 'Можуть загинути', hint: 'пʼять раундів, три чверті здоровʼя' },
];

/** Who shows up (F-080). The keys are the engine's THEMES; 'any' is the whole bestiary. */
const THEME_WORDS: { key: string; word: string }[] = [
  { key: 'any', word: 'Будь-хто' },
  { key: 'garrison', word: 'Гарнізон і флот' },
  { key: 'band', word: 'Банда й найманці' },
  { key: 'beasts', word: 'Звірі' },
  { key: 'droids', word: 'Дроїди й машини' },
  { key: 'dark', word: 'Темна сторона' },
];

/** What winning means, beyond killing everyone (F-080). The keys are the engine's GOALS. */
const GOAL_WORDS: { key: string; word: string }[] = [
  { key: 'destroy', word: 'Вибити всіх' },
  { key: 'escape', word: 'Відірватись' },
  { key: 'hold', word: 'Протриматись' },
  { key: 'door', word: 'Не пустити' },
];

/**
 * The fight generator (F-079, F-080). The GM says who shows up, what winning means and
 * how hard; the server says which creatures — out of the bestiary, against the budget
 * this party can take right now (F-078) — and says why.
 * Nothing is in the fight until the GM queues it: until then it is only a suggestion.
 */
export function Generator(
  { generate, proposal: anyProposal, add, space }:
  {
    generate: (difficulty: string, options?: { seed?: number; theme?: string; goal?: string; challenge?: boolean; space?: boolean }) => void;
    proposal: EncounterProposal | null;
    add: (monster: string, count: number, hp?: number) => void;
    /**
     * A space encounter (F-082): the party's ship against ships built from the book. No
     * theme and no weak-spot switch — the gaps are the empty stations — and "into the
     * queue" adds ships by size and tier, the way the space fight adds them by hand.
     */
    space?: { addShips: (size: EnemyShipSize, tier: number, count: number) => void };
  },
): JSX.Element {
  const term = useTerm();
  const [sent, setSent] = useState(false);
  const [theme, setTheme] = useState('any');
  const [goal, setGoal] = useState('destroy');
  const [challenge, setChallenge] = useState(false);
  // One proposal slot serves both: each screen shows only the kind it asked for.
  const proposal = anyProposal !== null && (anyProposal.space !== undefined) === (space !== undefined) ? anyProposal : null;
  const encounter = proposal?.encounter ?? null;
  const ask = (difficulty: string): void => {
    setSent(false);
    generate(difficulty, space === undefined ? { theme, goal, challenge } : { goal, space: true });
  };
  return (
    <div className="combat-generate">
      <h3>{space === undefined ? 'Згенерувати бій' : 'Згенерувати космічну зустріч'}</h3>
      {space === undefined && <div className="generate-pick">
        <span className="generate-label">Хто</span>
        <div className="chips">
          {THEME_WORDS.map((one) => (
            <button
              key={one.key}
              type="button"
              className={`chip${theme === one.key ? ' chosen' : ''}`}
              onClick={() => { setTheme(one.key); }}
            >
              {one.word}
            </button>
          ))}
        </div>
      </div>}
      <div className="generate-pick">
        <span className="generate-label">Перемога</span>
        <div className="chips">
          {GOAL_WORDS.map((one) => (
            <button
              key={one.key}
              type="button"
              className={`chip${goal === one.key ? ' chosen' : ''}`}
              onClick={() => { setGoal(one.key); }}
            >
              {one.word}
            </button>
          ))}
        </div>
      </div>
      {space === undefined && (
        <label className="generate-challenge">
          <input
            type="checkbox"
            checked={challenge}
            onChange={(event) => { setChallenge(event.target.checked); }}
          />
          Дати виклик слабкому місцю партії
        </label>
      )}
      {proposal !== null && proposal.gaps.length > 0 && (
        <ul className="generate-gaps">
          {proposal.gaps.map((gap) => <li key={gap.key}>{gap.uk}</li>)}
        </ul>
      )}
      <div className="buttons">
        {DIFFICULTY_WORDS.map((level) => (
          <button
            key={level.key}
            type="button"
            className={proposal?.difficulty === level.key ? 'chosen' : ''}
            onClick={() => { ask(level.key); }}
          >
            {level.word}
            <small>{level.hint}</small>
          </button>
        ))}
      </div>
      {proposal !== null && (
        <div className="proposal">
          {encounter === null ? (
            <p className="hint">
              {space === undefined
                ? 'Під цей бюджет у бестіарії нічого не підійшло. Спробуй іншу складність.'
                : 'Під цей бюджет жоден корабель із книги не підійшов. Спробуй іншу складність.'}
            </p>
          ) : (
            <>
              <ul className="proposal-list">
                {encounter.groups.map((group) => (
                  <li key={group.key}>
                    {group.ship === undefined ? (
                      <b><TermLink kind="monster" english={group.name}>{term('monster', group.name)}</TermLink> × {group.count}</b>
                    ) : (
                      <b>Ворожий корабель · {SIZE_UK[group.ship.size] ?? group.ship.size} ({group.ship.size}) · тір {group.ship.tier} × {group.count}</b>
                    )}
                    <small>
                      {group.ship === undefined ? `CR ${group.challenge}` : 'корпус і щити'} · {group.hitPointsEach} ХП · КБ {group.armorClass} ·{' '}
                      {group.damagePerRoundEach} шкоди за раунд
                    </small>
                  </li>
                ))}
              </ul>
              <p className="proposal-why">{encounter.why}</p>
              {proposal.goal !== 'destroy' && <p className="proposal-goal">{proposal.goalNote}</p>}
              <details>
                <summary>Звідки це число</summary>
                <ul className="proposal-notes">
                  {[...encounter.notes, ...proposal.budget.notes].map((note) => <li key={note}>{note}</li>)}
                  <li>
                    {proposal.space === undefined
                      ? `Партія: ${String(proposal.party.standing)} на ногах, ${String(proposal.party.hitPointsNow)} з ${String(proposal.party.hitPointsMax)} ХП, ${String(proposal.party.damagePerRound)} шкоди за раунд.`
                      : `«${proposal.space.name}»: ${String(proposal.party.hitPointsNow)} з ${String(proposal.party.hitPointsMax)} корпусу й щитів, ${String(proposal.party.damagePerRound)} шкоди за раунд.`}
                  </li>
                  {proposal.space !== undefined && proposal.party.explain.notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </details>
              <div className="buttons">
                <button
                  type="button"
                  onClick={() => { ask(proposal.difficulty); }}
                >
                  Ще раз
                </button>
                <button
                  type="button"
                  className="next-turn"
                  onClick={() => {
                    for (const group of encounter.groups) {
                      if (group.ship !== undefined && space !== undefined) space.addShips(group.ship.size, group.ship.tier, group.count);
                      else add(group.key, group.count);
                    }
                    setSent(true);
                  }}
                >
                  У чергу
                </button>
              </div>
              {sent && <p className="hint">Поставлено в чергу бою — далі як завжди.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Who acts now, on the GM's board (F-109): a party member with who throws for them, or
 * an enemy with its hit points, armour class and attacks — the numbers the GM needs for
 * that turn, without hunting for the row in the queue.
 */
function ActingCard({ fighter }: { fighter: Fighter | null }): JSX.Element {
  const term = useTerm();
  if (fighter === null) {
    return <p className="hint">Поки ще ніхто: чекаємо кидки ініціативи, тоді «Наступний хід».</p>;
  }
  const who = fighterName(fighter, term);
  const e = fighter.enemy;
  return (
    <div className={fighter.kind === 'enemy' ? 'acting foe' : 'acting'}>
      <b className="acting-name">
        {fighter.kind === 'enemy' && fighter.monster !== undefined ? <TermLink kind="monster" english={fighter.monster}>{who}</TermLink> : who}
      </b>
      <span className="acting-line">
        ініціатива {fighter.said ?? fighter.total ?? '—'}
        {skipsTurn(fighter) ? ' · пропускає хід' : ''}
      </span>
      {e !== undefined ? (
        <>
          <span className="acting-stats">
            <span>ХП {e.hp} / {e.maxHp}</span>
            <span>КБ {e.ac}</span>
            <span>швидкість {e.speed}</span>
          </span>
          {e.attacks.length > 0 && (
            <ul className="acting-attacks">
              {e.attacks.map((a) => (
                <li key={a.name}>
                  {a.name} <b>{signed(a.toHit)}</b>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <span className="hint">
          {fighter.counts === 'player' ? 'кидає й рахує гравець — його число прийде з телефона' : 'кидок вписує гравець, застосунок додає модифікатор'}
        </span>
      )}
      {(fighter.conditions ?? []).length > 0 && <span className="acting-line">стани: {(fighter.conditions ?? []).join(', ')}</span>}
    </div>
  );
}

/**
 * The last attack typed on a phone, on the GM's board (F-057): the person's number big,
 * the sheet's beside it, and ≠ when they differ — the GM decides, as with initiative.
 */
/**
 * The throw on the table (F-149): what the player threw, the sum they said, and the
 * item's own line. The GM presses the number on each enemy it caught — full, or half
 * for a save — and then says he is done. The app never decides who it reached.
 */
function ThrowLine(
  { thrown, enemies, damage, done }:
  {
    thrown: ThrownItem;
    enemies: Fighter[];
    damage?: (enemy: string, amount: number) => void;
    done?: () => void;
  },
): JSX.Element {
  const half = Math.floor(thrown.total / 2);
  return (
    <div className="thrown">
      <p className="thrown-what">
        <b>{name(thrown.character)}</b> кинув {thrown.item}: <b>{thrown.total}</b>
        <small>
          {' '}
          {thrown.damage}
          {thrown.save !== undefined && ` · ${ABILITY_UK[thrown.save.ability] ?? thrown.save.ability} DC ${thrown.save.dc}`}
          {thrown.area !== undefined && thrown.area !== '' && ` · ${thrown.area}`}
        </small>
      </p>
      {damage !== undefined && enemies.length > 0 && (
        <ul className="thrown-targets">
          {enemies.map((enemy) => (
            <li key={enemy.id}>
              <span className="name">{enemy.name}</span>
              <button type="button" onClick={() => damage(enemy.id, thrown.total)}>{thrown.total}</button>
              <button type="button" onClick={() => damage(enemy.id, half)}>
                половина {half}
              </button>
            </li>
          ))}
        </ul>
      )}
      {enemies.length === 0 && <p className="hint">У бою поки немає ворогів — додай їх, тоді роздай шкоду.</p>}
      {done !== undefined && <button type="button" className="thrown-done" onClick={done}>готово</button>}
    </div>
  );
}

function LastAttackLine({ attack }: { attack: LastAttack }): JSX.Element {
  const term = useTerm();
  const counted = attack.said ?? attack.total;
  const differs = attack.said !== null && attack.total !== null && attack.said !== attack.total;
  return (
    <p className="last-attack">
      Атака: <b>{name(attack.character)}</b> — {term('weapon', attack.weapon)}: <b>{counted}</b>
      <small>
        {attack.said === null
          ? ` (${attack.roll} за листом)`
          : ` ${differs ? '≠ ' : ''}лист: ${attack.total} (випало ${attack.roll})`}
      </small>
    </p>
  );
}

/** ●●○ — marks out of three. */
const marks = (n: number): string => '●'.repeat(n) + '○'.repeat(Math.max(0, DEATH_SAVES_LIMIT - n));

/** The death saves in one line, for the GM's card and the phone alike (F-058). */
export function deathSavesText(state: CharacterState): string {
  const d = deathSavesOf(state);
  if (d.failures >= DEATH_SAVES_LIMIT) return 'три провали — що це означає, вирішує майстер';
  if (d.successes >= DEATH_SAVES_LIMIT) return 'стабілізований: живий, без свідомості';
  return `успіхів ${d.successes} з ${DEATH_SAVES_LIMIT} · провалів ${d.failures} з ${DEATH_SAVES_LIMIT}`;
}

/**
 * At 0 hit points (F-058): the phone shows the three and three, and takes the d20 rolled
 * at the table. A death save is a bare d20 — nothing is added to it (F-095), so there is
 * one field whoever counts. The book decides what a roll does; three failures only stop
 * the rolling — the table decides the rest.
 */
export function DeathSavesBlock({
  state,
  roll,
}: {
  state: CharacterState;
  roll: (value: number) => void;
}): JSX.Element {
  const d = deathSavesOf(state);
  const over = d.failures >= DEATH_SAVES_LIMIT || d.successes >= DEATH_SAVES_LIMIT;
  // Three successes: stable — by the book still unconscious at 0 (F-117). Say what helps.
  if (d.successes >= DEATH_SAVES_LIMIT) {
    return (
      <section className="death-saves stable">
        <h3>Ти стабілізований</h3>
        <p>Ти не вмираєш і більше не кидаєш рятівних, але за книгою лишаєшся без свідомості на 0 ХП.</p>
        <p className="hint">Що підніме:</p>
        <ul className="stable-help">
          <li>лікування — сила, предмет, аптечка: майстер додає ХП;</li>
          <li>короткий відпочинок — і кубики здоровʼя: їх можна витратити й на 0 ХП (вкладка «Лист», «Кубики здоровʼя»);</li>
          <li>якщо ніхто не лікує — через 1d4 години сам отримаєш 1 ХП: це скаже майстер.</li>
        </ul>
        <p className="hint">Будь-яка шкода знову робить тебе нестабільним — тоді знову рятівні.</p>
      </section>
    );
  }
  return (
    <section className="death-saves">
      <h3>Ти без свідомості</h3>
      <p className="marks">
        <span>успіхи <b>{marks(d.successes)}</b></span>
        <span>провали <b>{marks(d.failures)}</b></span>
      </p>
      {over ? (
        <p className="hint">{deathSavesText(state)}</p>
      ) : (
        <>
          <p className="hint">
            Кинь d20 і впиши, що випало — без жодних модифікаторів. 10 і більше — успіх, 1 — два
            провали, 20 — встаєш з 1 ХП.
          </p>
          <RollInput label="Рятівний від смерті: d20" sum="none" button="рятівний" submit={(value) => roll(value)} />
        </>
      )}
    </section>
  );
}

/** Damage dice without the modifier: "1d8 + 4" → "1d8". The person adds theirs (ADR 0007). */
export function diceOnly(damage: string): string {
  return damage.replace(/\s*[+-]\s*\d+\s*$/, '');
}

/** Pools the turn screen lets you spend with one tap. */
const TURN_POOLS: { field: 'forcePointsUsed' | 'techPointsUsed' | 'superiorityDiceUsed'; label: string; max: (s: SheetSummary) => number | undefined; note: (s: SheetSummary) => string }[] = [
  { field: 'forcePointsUsed', label: 'Сила', max: (s) => s.forcePoints?.max, note: (s) => (s.forcePoints === undefined ? '' : `DC ${s.forcePoints.dcLight === s.forcePoints.dcDark ? s.forcePoints.dcLight : `${s.forcePoints.dcLight}/${s.forcePoints.dcDark}`}`) },
  { field: 'techPointsUsed', label: 'Техніка', max: (s) => s.techPoints?.max, note: (s) => (s.techPoints === undefined ? '' : `DC ${s.techPoints.dc}`) },
  { field: 'superiorityDiceUsed', label: 'Суперіориті', max: (s) => s.superiority?.quantity, note: (s) => s.superiority?.size ?? '' },
];

/** The groups of a turn, in the order the table thinks of them (F-107). */
const TURN_GROUPS: [TurnAction['group'], string][] = [
  ['action', 'Дія'], ['bonus', 'Бонусна дія'], ['reaction', 'Реакція'], ['other', 'Інше — без дії або разом з атакою'],
];

/**
 * "Your turn" on the phone (F-057): what is needed right now, and nothing else — the
 * attacks, the maneuvers with their DC, the pools to spend, and "turn over".
 *
 * An attack is a roll, so ADR 0007 applies: when the person counts, they type what came
 * up and what they made of it, and no to-hit bonus sits next to the field — remembering
 * it is theirs. The damage dice stay: which die to throw is what the app is for.
 */
/**
 * Things that are thrown at the enemy (F-149): a grenade, a detonator. The screen shows
 * what the item says — the dice, the save, how far it reaches — and takes the sum the
 * person worked out themselves (ADR 0007). It rolls nothing and hurts nobody: the GM
 * on the other screen decides who it caught.
 */
export function Throwables(
  { items, used, throwItem }:
  { items: HomebrewItem[]; used?: StateValue; throwItem: (item: string, total: number) => void },
): JSX.Element | null {
  const [sums, setSums] = useState<Record<string, string>>({});
  const can = items.filter((item) => item.throw !== undefined && itemsLeft(item, used) > 0);
  if (can.length === 0) return null;
  return (
    <div className="throwables">
      <h3>Кинути</h3>
      {can.map((item) => {
        const about = item.throw as NonNullable<HomebrewItem['throw']>;
        const typed = sums[item.name] ?? '';
        const total = Number(typed);
        const ready = typed.trim() !== '' && Number.isInteger(total);
        return (
          <form
            key={item.name}
            className="throwable"
            onSubmit={(event) => {
              event.preventDefault();
              if (!ready) return;
              throwItem(item.name, total);
              setSums({ ...sums, [item.name]: '' });
            }}
          >
            <span className="throwable-what">
              <b>{item.name}</b>
              <small className="left"> лишилось {itemsLeft(item, used)}</small>
              <small>
                {' '}
                {about.damage}
                {about.save !== undefined && ` · ${ABILITY_UK[about.save.ability] ?? about.save.ability} DC ${about.save.dc}`}
                {about.area !== undefined && about.area !== '' && ` · ${about.area}`}
              </small>
            </span>
            <input
              type="number"
              value={typed}
              onChange={(event) => setSums({ ...sums, [item.name]: event.target.value })}
              placeholder="скільки випало"
              aria-label={`Сума кидка: ${item.name}`}
            />
            <button type="submit" disabled={!ready}>кинути</button>
          </form>
        );
      })}
    </div>
  );
}

export function MyTurn({
  combat,
  character,
  sheet,
  state,
  counts,
  attack,
  spend,
  use,
  party = [],
  done,
  companionRules,
}: {
  combat: CombatState;
  character: string;
  sheet: SheetSummary;
  state: CharacterState;
  counts: WhoCounts;
  attack: (weapon: string, value: number, said?: number) => void;
  spend: (field: 'forcePointsUsed' | 'techPointsUsed' | 'superiorityDiceUsed') => void;
  /** Pressing a power or a maneuver: it pays its own price in one go (F-182). */
  use?: (changes: CharacterState, note: string, base: CharacterState) => void;
  /** The party, so a power used on somebody can say on whom (F-182). */
  party?: string[];
  done: () => void;
  /** The book's sentences on fighting with a companion — only for someone who has one (F-039). */
  companionRules?: string[];
}): JSX.Element {
  const term = useTerm();
  const last = combat.lastAttack?.character === character && combat.lastAttack.round === combat.round ? combat.lastAttack : undefined;
  const lost = typeof state.hitPointsLost === 'number' ? state.hitPointsLost : 0;
  if (sheet.maxHitPoints - lost <= 0) {
    // Unconscious (F-095): the whole turn is one death save — no attacks, no pools, and
    // no "turn over" either; the GM moves the turn on.
    return (
      <section className="my-turn down">
        <h2>Твій хід · раунд {combat.round}</h2>
        <p className="hint">
          Ти без свідомості: у цей хід — лише рятівний від смерті. Кинь його в блоці «Ти без
          свідомості» вище; хід далі передасть майстер.
        </p>
      </section>
    );
  }
  return (
    <section className="my-turn">
      <h2>Твій хід · раунд {combat.round}</h2>
      {/* By the kind of action they take, as the book says (F-107). */}
      {TURN_GROUPS.map(([group, title]) => {
        // A sheet from before F-107 has no turn actions: its weapons are still an action.
        const all: TurnAction[] = sheet.turnActions ?? sheet.attacks.map((a, i) => ({ kind: 'weapon', name: a.name, group: 'action', detail: '', attack: i }));
        const things = all.filter((x) => x.group === group);
        if (things.length === 0) return null;
        return (
          <div key={group} className="turn-group">
            <h3>{title}</h3>
            <ul className="turn-actions">
              {things.map((x) => {
                const a = x.attack === undefined ? undefined : sheet.attacks[x.attack];
                return (
                  <li key={`${x.kind}-${x.name}`} className={x.problem === undefined ? 'turn-action' : 'turn-action no'}>
                    <span className="what">
                      <TermLink kind={x.kind === 'weapon' ? 'weapon' : x.kind === 'power' ? 'power' : 'maneuver'} english={x.name}>
                        {term(x.kind === 'weapon' ? 'weapon' : x.kind === 'power' ? 'power' : 'maneuver', x.name)}
                      </TermLink>
                      <small>
                        {' '}
                        {a !== undefined && counts === 'app' ? `${signed(a.toHit)} · ${a.damageDice} ${term('damage', a.damageType)}` : x.detail}
                      </small>
                      {x.problem !== undefined && <small className="problem">{x.problem}</small>}
                      {x.attack !== undefined && counts === 'player' && <AttackHintLine sheet={sheet} index={x.attack} />}
                      {x.attack !== undefined && <RollMode mode={sheet.rollModes?.[`attack:${x.attack}`]} why={sheet.rollModeWhy?.[`attack:${x.attack}`]} />}
                    </span>
                    {a !== undefined && (
                      <RollInput
                        label={`Атака: ${a.name}, що випало на d20`}
                        sum={counts === 'player' ? 'required' : 'none'}
                        button="атака"
                        submit={(value, said) => attack(a.name, value, said)}
                      />
                    )}
                    {/* A power or a maneuver pays its own price in one press (F-182). */}
                    {a === undefined && use !== undefined && (
                      <SpendAction action={x} sheet={sheet} state={state} party={party} spend={use} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {last !== undefined && (
        <p className="hint">
          Записано: {term('weapon', last.weapon)} — {last.said ?? last.total} (випало {last.roll}). Влучання вирішує майстер.
        </p>
      )}
      <div className="turn-pools">
        {TURN_POOLS.map((p) => {
          const max = p.max(sheet);
          if (max === undefined) return null;
          const used = typeof state[p.field] === 'number' ? (state[p.field] as number) : 0;
          const left = Math.max(0, max - used);
          return (
            <span key={p.field} className="pool">
              <small>{p.label}</small>
              <b>
                {left}<i>/{max}</i>
              </b>
              <small className="note">{p.note(sheet)}</small>
              <button type="button" disabled={left === 0} onClick={() => spend(p.field)}>
                −1
              </button>
            </span>
          );
        })}
      </div>
      {companionRules !== undefined && companionRules.length > 0 && (
        <div className="companion-rules">
          <h3>З компаньйоном</h3>
          {companionRules.map((r) => (
            <p key={r} className="hint">{r}</p>
          ))}
        </div>
      )}
      <button type="button" className="turn-done" onClick={done}>
        Хід завершено
      </button>
    </section>
  );
}

/**
 * The player's side of the fight (F-054): throw the d20, type it, see where you stand.
 * The big "your turn" screen with the attacks to hand is F-057; here it is one line.
 */
export function MyInitiative({
  combat,
  character,
  counts,
  roll,
}: {
  combat: CombatState;
  character: string;
  /** Who counts for this character (F-064): the person or the app. */
  counts: WhoCounts;
  /** A roll for this character — or, with `whom`, for its companion (F-039). */
  roll: (value: number, said?: number, whom?: string) => void;
}): JSX.Element {
  const term = useTerm();
  const mine = combat.order.find((f) => f.character === character);
  const current = combat.order.find((f) => f.id === combat.turn);
  // Enemies as the player sees them across the table: a name and a word, no numbers (F-055).
  const foes = combat.order.filter((f) => f.kind === 'enemy');
  return (
    <div className="my-initiative">
      <h3>Бій · раунд {combat.round}</h3>
      {mine === undefined ? (
        <p className="hint">Тебе в цьому бою немає.</p>
      ) : mine.roll === null ? (
        <>
          <p className="hint">
            {counts === 'player'
              ? `Кинь d${INITIATIVE_DIE}, додай свої модифікатори сам і впиши обидва числа.`
              : `Кинь d${INITIATIVE_DIE} і впиши, що випало — додам ${signed(mine.modifier)} за ініціативу.`}
          </p>
          <RollInput
            label={`Що випало на d${INITIATIVE_DIE}`}
            sum={counts === 'player' ? 'required' : 'none'}
            submit={roll}
          />
        </>
      ) : (
        <p className="state-row">
          <span className="label">Твоя ініціатива</span>
          <b className="value">{mine.said ?? mine.total}</b>
          <small>
            {mine.said === null ? `${mine.roll} ${signed(mine.modifier)}` : `випало ${mine.roll}`}
          </small>
        </p>
      )}
      {mine?.companion !== undefined && (
        mine.companion.roll === null ? (
          <>
            <p className="hint">
              {mine.companion.name} кидає свою ініціативу: дієте разом, на меншому з двох чисел.
            </p>
            <RollInput
              label={`Що випало на d${INITIATIVE_DIE} у ${mine.companion.name}`}
              sum={counts === 'player' ? 'optional' : 'none'}
              button="ініціатива дроїда"
              submit={(value, said) => roll(value, said, mine.companion?.id)}
            />
          </>
        ) : (
          <p className="state-row">
            <span className="label">{mine.companion.name}</span>
            <b className="value">{mine.companion.said ?? mine.companion.total}</b>
            <small>разом на меншому</small>
          </p>
        )
      )}
      <p className={current?.character === character ? 'turn-now' : 'hint'}>
        {current === undefined
          ? 'Хід ще нічий — чекаємо кидки.'
          : current.character === character
            ? 'Зараз твій хід.'
            : `Зараз хід: ${fighterName(current, term)}.`}
        {mine !== undefined && current !== undefined && current.character !== character && (() => {
          const left = turnsUntil(combat, mine.id);
          return left === null || left === 0 ? null : ` До твого ходу: ${left}.`;
        })()}
      </p>
      {foes.length > 0 && (
        <ul className="foes">
          {foes.map((f) => (
            <li key={f.id} className={f.status === 'знешкоджений' ? 'down' : undefined}>
              <span>
                {fighterName(f, term)}
                {(f.conditions ?? []).length > 0 && (
                  <small className="foe-conditions"> · {(f.conditions ?? []).map((c) => term('condition', c)).join(', ')}</small>
                )}
              </span>
              <small>{f.status}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Who counts, player by player (F-064, ADR 0007).
 *
 * The default is that the person counts, because adding your own modifiers — and
 * remembering where they come from — is half of what people come to the table for. The
 * switch is here for the exceptions: someone new, someone young, someone who would
 * rather the arithmetic went away. It is the GM's to flip, and it holds between
 * sessions: it lives in a file in state/, not in this page.
 */
export function CountsSwitch({
  characters,
  counts,
  set,
}: {
  characters: string[];
  counts: Record<string, WhoCounts>;
  set: (character: string, who: WhoCounts) => void;
}): JSX.Element {
  return (
    <section className="counts">
      <h2>Хто рахує кидки</h2>
      <ul>
        {characters.map((slug) => {
          const who = whoCounts(counts, slug);
          return (
            <li key={slug}>
              <span className="who">{name(slug)}</span>
              <span className="switch" role="group" aria-label={`Хто рахує за ${name(slug)}`}>
                <button type="button" className={who === 'player' ? 'on' : undefined} onClick={() => set(slug, 'player')}>
                  гравець
                </button>
                <button type="button" className={who === 'app' ? 'on' : undefined} onClick={() => set(slug, 'app')}>
                  застосунок
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        «Гравець» — кидає кубик, додає свої модифікатори сам і вписує суму; застосунок
        рахує своє число й показує тобі поруч, для звірки. «Застосунок» — додає модифікатор
        сам, як раніше. Різниця в числах — не обовʼязково помилка гравця: лист буває
        застарілим, а за столом буває бонус, про який застосунок не знає.
      </p>
    </section>
  );
}

/**
 * The rest buttons. One announcement at the table is one button here, for everyone.
 *
 * What a rest gives back is not the same for everyone, and the app does not guess: the
 * server reads each character's own class text. Hit dice are deliberately left alone —
 * spending them is the player's choice and the player's roll.
 */
export function Rests({
  rest,
  traits = [],
}: {
  rest: (kind: 'short' | 'long') => void;
  /** Party features that change how a rest goes (F-113), to keep in mind before pressing. */
  traits?: { who: string; name: string; text: string }[];
}): JSX.Element {
  return (
    <section className="rests">
      <h2>Відпочинок</h2>
      <div className="buttons">
        <button type="button" onClick={() => rest('short')}>
          Короткий
          <small>повертає те, що повертає короткий: техніку, суперіориті</small>
        </button>
        <button type="button" onClick={() => rest('long')}>
          Довгий
          <small>ХП, усі пули, половина кубиків здоровʼя, виснаження −1</small>
        </button>
      </div>
      <p className="hint">
        Кубики здоровʼя витрачають гравці: скільки й що випало — вирішують вони.
        Довгий відпочинок повертає половину від усіх (мінімум один).
      </p>
      {traits.map((t) => (
        <p key={`${t.who}-${t.name}`} className="rest-trait">
          <b>{t.who} · {t.name}</b> — {t.text}
        </p>
      ))}
    </section>
  );
}

/** Shown on every demo screen, so nobody mistakes demo clicks for the real session. */
export function DemoBanner(): JSX.Element {
  return (
    <p className="demo-banner">
      ДЕМО · зміни йдуть в окремий журнал і зникають при наступному запуску.
      Справжні сесії не зачеплені.
    </p>
  );
}

const nn = (n: number): string => String(n).padStart(2, '0');

/** One sentence about the last session closing — what the GM sees after the button. */
export function closedText(c: SessionClosed): string {
  const head = `Сесію ${nn(c.closed)} закрито, почалась сесія ${nn(c.opened)}.`;
  return c.save.saved
    ? `${head} Збережено в git: коміт ${c.save.commit}.`
    : `${head} У git НЕ збережено: ${c.save.reason}.`;
}

/** How many kilobytes the one file weighs — the owner is looking for it in Explorer. */
const weigh = (bytes: number): string => (bytes < 1024
  ? `${String(bytes)} Б`
  : bytes < 1024 * 1024 ? `${String(Math.round(bytes / 1024))} КБ` : `${(bytes / 1048576).toFixed(1)} МБ`);

/**
 * The one file to take away (F-180), said in the plainest words there are: which file,
 * where it lies, and what happens if it is left behind. The folder goes on its own line
 * and the name on the next one, because this is read off a laptop screen at midnight and
 * then typed into Explorer.
 */
export function TakeAway({ bundle }: { bundle: SessionBundle }): JSX.Element {
  if (!bundle.made) {
    return (
      <p className="refusal">
        Один файл сесії НЕ записався: {bundle.reason}. Стан усе одно лежить у теці state —
        скопіюй її руками, перш ніж щось робити з текою застосунку.
      </p>
    );
  }
  const cut = Math.max(bundle.file.lastIndexOf('/'), bundle.file.lastIndexOf('\\'));
  return (
    <div className="take-away">
      <b>Забери цей один файл — у ньому вся сесія</b>
      <code className="take-away-dir">{cut < 0 ? '' : bundle.file.slice(0, cut)}</code>
      <code className="take-away-file">{cut < 0 ? bundle.file : bundle.file.slice(cut + 1)}</code>
      <small>
        Файлів усередині — {bundle.files}, разом {weigh(bundle.bytes)}. Відкривається подвійним
        кліком. Поки його не скопійовано кудись іще, сесія лишається на цьому компʼютері.
      </small>
    </div>
  );
}

/**
 * End of the evening. The log rolls over to the next session and state/ is committed
 * to git, so the campaign has a history the owner can push and restore. Nobody's hit
 * points change: state carries over, only the log file is new.
 */
export function Session({
  session,
  lastClosed,
  close,
  handouts = [],
}: {
  session: number;
  lastClosed: SessionClosed | null;
  close: () => void;
  /** Everything handed out so far: what this evening holds is counted from it (F-170). */
  handouts?: Handout[];
}): JSX.Element {
  const mine = handouts.filter((h) => h.session === session).length;
  return (
    <section className="session">
      <h2>Сесія {session === 0 ? '…' : nn(session)}</h2>
      {/* F-170: the button was pressed not once in thirteen games, and no wonder — it
          said nothing about what it would do or what was already behind it. */}
      <p className="hint">
        У цій сесії роздатків — {mine}.
        {session > 1 && ` Раніше закриті: сесії 1–${nn(session - 1)}.`}
      </p>
      <p className="hint">
        Закриття запише теку state у git окремим комітом і відкриє сесію {session === 0 ? '…' : nn(session + 1)}.
        ХП, пули, умови й роздатки лишаються як є — новим стає лише файл журналу.
      </p>
      {/* F-180: and the thing the evening of 13.12 was missing — one file to take away. */}
      <p className="hint">
        Окрім коміту застосунок складе <b>один файл</b> з усією текою state і покладе його
        <b> поруч із текою застосунку</b>, а не всередині: теку можна видалити, і файл лишиться.
        Після закриття тут буде написано, який це файл і де він.
      </p>
      {lastClosed !== null && (
        <p className={lastClosed.save.saved ? 'saved' : 'refusal'}>{closedText(lastClosed)}</p>
      )}
      {lastClosed?.bundle !== undefined && <TakeAway bundle={lastClosed.bundle} />}
      <div className="buttons">
        {session === 0 ? (
          // Until the server says which session this is, there is nothing to close.
          <button type="button" disabled>Закрити сесію</button>
        ) : (
          <ConfirmButton
            label="Закрити сесію"
            question={`Закрити сесію ${nn(session)} і зберегти її в git?`}
            yes={`так, закрити ${nn(session)}`}
            onConfirm={close}
          />
        )}
      </div>
    </section>
  );
}

/**
 * What has happened, newest first — the GM's notification feed.
 *
 * It is not a separate mechanism: every line is already in the event log (ADR 0002),
 * and undo is an ordinary change back to where the run started, written as a new line.
 * Nothing in the log is ever rewritten.
 */
export function Feed({
  events,
  undo,
  fights = [],
  sceneNotes = [],
  undoScene,
  rawNotes = [],
  undoRaw,
}: {
  events: GameEvent[];
  undo: (row: FeedRow) => void;
  /** Ended fights, shown among the changes at the moment each ended (F-059). */
  fights?: FightSummary[];
  /** What changed in the scene — NPCs and weather — newest last (F-085, F-086). */
  sceneNotes?: SceneNote[];
  /** Take one scene line back (F-090, F-086). Absent — the lines are only shown. */
  undoScene?: (undo: SceneUndo) => void;
  /** Choices written into the characters' files, oldest first (F-135). */
  rawNotes?: RawNote[];
  /** Take a written choice back. Absent — the lines are only shown. */
  undoRaw?: (id: string) => void;
}): JSX.Element {
  const now = Date.now();
  const rows = collapse(events).slice(0, 12);
  const oldest = rows.at(-1)?.at ?? 0;
  const shownFights = [...fights].filter((f) => rows.length < 12 || f.endedAt >= oldest).reverse();
  const shownNotes = [...sceneNotes].slice(-6).reverse();
  return (
    <section className="feed">
      <h2>Що сталося</h2>
      {shownNotes.length > 0 && (
        <ul className="npc-notes">
          {shownNotes.map((note) => (
            <li key={`${note.at}-${note.text}`}>
              {note.text} <small>· {whenText(note.at, now)}</small>
              {undoScene !== undefined && note.undo !== undefined && (
                <button type="button" className="undo" onClick={() => undoScene(note.undo as SceneUndo)}>
                  відкотити
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {rawNotes.length > 0 && (
        <ul className="raw-notes">
          {[...rawNotes].slice(-6).reverse().map((note) => (
            <li key={note.id} className={note.undone ? 'undone' : undefined}>
              <span className="who">{note.name ?? name(note.character)}</span> {note.text}
              {note.isUndo && <i className="mark"> ↩ відкат</i>}
              <small> · у листі · {whenText(note.at, now)}</small>
              {undoRaw !== undefined && !note.isUndo && !note.undone && (
                <button type="button" className="undo" onClick={() => undoRaw(note.id)}>
                  відкотити
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {shownFights.length > 0 && (
        <ul className="fights">
          {shownFights.map((f) => (
            <li key={f.endedAt} className="fight">
              <span className="what">{fightText(f)}</span>
              <span className="when">{whenText(f.endedAt, now)}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length === 0 ? (
        <p className="hint">Поки ніхто нічого не змінив.</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={`${row.id}-${row.field}`} className={row.isUndo ? 'undone' : undefined}>
              <span className="who">{authorText(row.author, name)}</span>
              <span className="what">
                {subjectText(row, LABELS[row.field], name)}
                {/* Things and credits say what happened (F-160): thrown away, used, given. */}
                {SAYS_WHAT.has(row.field) && row.note !== undefined && row.note !== '' && <i className="feed-note"> · {row.note}</i>}
                {row.isUndo && <i className="mark"> ↩ відкат</i>}
                {isMismatch(row) && (
                  <i className="mark differs" title={row.note}>
                    {' '}≠ числа розійшлись
                  </i>
                )}
              </span>
              <span className="change">
                {valueText(row.from, row.field)} → <b>{valueText(row.to, row.field)}</b>
                {row.count > 1 && <i className="times"> ×{row.count}</i>}
              </span>
              <span className="when">{whenText(row.at, now)}</span>
              <button type="button" className="undo" onClick={() => undo(row)}>
                відкотити
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Fields whose note says more than the numbers do (F-160): what was used, thrown, given. */
const SAYS_WHAT = new Set(['holotableItemsUsed', 'holotableItemsAdded', 'holotableCreditsGiven', 'holotableCreditsTaken']);

const ABILITY_SHORT: { key: string; label: string }[] = [
  { key: 'Strength', label: 'СИЛ' },
  { key: 'Dexterity', label: 'СПР' },
  { key: 'Constitution', label: 'СТА' },
  { key: 'Intelligence', label: 'ІНТ' },
  { key: 'Wisdom', label: 'МУД' },
  { key: 'Charisma', label: 'ХАР' },
];

const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

const asNumber = (value: unknown): number => (typeof value === 'number' ? value : 0);

/**
 * A number with its breakdown on hover (F-042). Without a breakdown it is just the
 * number — never an empty hint.
 */
const EFFECT_LABEL = 'ефект: ';

/**
 * Which effects changed this number (F-103): the engine writes each one into the number's
 * breakdown under the effect label and its source. Hit points have no line of their own — they grow with
 * Constitution — so an effect on Constitution counts for them too.
 */
export function effectSources(sheet: SheetSummary | undefined, what: string): string[] {
  if (sheet === undefined) return [];
  const own = (key: string): string[] =>
    (sheet.explain?.[key]?.parts ?? []).filter((p) => p.label.startsWith(EFFECT_LABEL)).map((p) => p.label.slice(EFFECT_LABEL.length));
  return what === 'hitPoints' ? [...own('hitPoints'), ...own('ability:Constitution')] : own(what);
}

/** The words a lit number says about where it came from. */
const fromEffects = (sources: string[]): string => sources.map((s) => `${EFFECT_LABEL}${s}`).join('\n');

/** Where a tip stands (F-110): a sheet at the bottom on a phone, else by the number, on screen. */
export type TipPlace = { sheet: true } | { sheet: false; left: number; width: number; top?: number; bottom?: number };

/** The widest a tip gets on a laptop, and the narrowest screen that still is not a phone. */
const TIP_WIDTH = 352;
const PHONE_WIDTH = 600;
/** Room a tip needs below the number before it goes above instead. */
const TIP_ROOM = 180;

/**
 * Where to open a tip for a number at `r` on a screen `vw` × `vh` (F-110). On a phone it
 * is a sheet across the bottom, above the tabs; on a laptop it hangs under the number —
 * or over it near the bottom — and is pushed back in at the right edge.
 */
export function tipPlace(r: { left: number; top: number; bottom: number }, vw: number, vh: number): TipPlace {
  if (vw < PHONE_WIDTH) return { sheet: true };
  const width = Math.min(TIP_WIDTH, vw - 16);
  const left = Math.max(8, Math.min(r.left, vw - width - 8));
  return r.bottom + TIP_ROOM > vh ? { sheet: false, left, width, bottom: vh - r.top + 6 } : { sheet: false, left, width, top: r.bottom + 6 };
}

/**
 * A number that says where it comes from, on a tap (F-110). The browser's own tooltip
 * waits about a second and never opens under a finger, so this opens at once — finger,
 * mouse or keyboard — and closes on a second tap, a tap elsewhere or Escape. The tip is
 * drawn on the page itself (a portal), so no glass panel around the number can clip it.
 * Without a text it is just the number.
 */
export function Tip({ text, className, children }: { text: string | undefined; className?: string; children: ReactNode }): JSX.Element {
  const [place, setPlace] = useState<TipPlace | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (place === null) return;
    const away = (ev: Event): void => {
      const target = ev.target;
      if (target instanceof Node && (anchor.current?.contains(target) === true || tip.current?.contains(target) === true)) return;
      setPlace(null);
    };
    const key = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') setPlace(null);
    };
    const shut = (): void => setPlace(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', shut);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', shut);
    };
  }, [place]);
  if (text === undefined || text === '') return <span {...(className === undefined ? {} : { className })}>{children}</span>;
  const toggle = (): void => {
    if (place !== null) {
      setPlace(null);
      return;
    }
    const r = anchor.current?.getBoundingClientRect();
    if (r !== undefined) setPlace(tipPlace(r, window.innerWidth, window.innerHeight));
  };
  return (
    <span
      ref={anchor}
      {...(className === undefined ? {} : { className })}
      data-tip={text}
      role="button"
      tabIndex={0}
      aria-expanded={place !== null}
      onClick={(ev) => {
        ev.stopPropagation();
        toggle();
      }}
      onKeyDown={(ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        toggle();
      }}
    >
      {children}
      {place !== null &&
        createPortal(
          <span
            ref={tip}
            className={place.sheet ? 'tip sheet' : 'tip'}
            role="tooltip"
            onClick={() => setPlace(null)}
            {...(place.sheet ? {} : { style: { left: place.left, width: place.width, ...(place.top === undefined ? { bottom: place.bottom } : { top: place.top }) } })}
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

function Why({
  sheet,
  what,
  signedTotal,
  children,
}: {
  sheet: SheetSummary;
  what: string;
  signedTotal: boolean;
  children: ReactNode;
}): JSX.Element {
  const e = sheet.explain?.[what];
  // Hand edits on this number that are debt (F-043): marked, so they cannot pass as normal.
  const debt = (sheet.handEdits ?? []).filter((h) => h.key === what && h.verdict !== 'customItem');
  // A number an effect changed is lit (F-103).
  const lit = effectSources(sheet, what).length > 0;
  const number = e === undefined ? <>{children}</> : (
    <Tip className={lit ? 'why fx' : 'why'} text={explanationText(e, signedTotal)}>
      {children}
    </Tip>
  );
  if (debt.length === 0) return number;
  return (
    <>
      {number}
      <Tip className={`hand-edit ${debt.some((h) => h.verdict === 'unknown') ? 'unknown' : ''}`} text={debt.map((h) => h.text).join('\n')}>
        ✎
      </Tip>
    </>
  );
}

const VERDICT: Record<SheetSummary['handEdits'][number]['verdict'], string> = {
  unknown: 'походження невідоме',
  choice: 'невнесений вибір',
  redundant: 'зайва',
  customItem: 'власний предмет',
};

/** Every hand edit of the character, debt first (F-043). */
function HandEdits({ sheet }: { sheet: SheetSummary }): JSX.Element | null {
  const all = sheet.handEdits ?? [];
  const debt = all.filter((h) => h.verdict !== 'customItem');
  if (all.length === 0) return null;
  const order = ['unknown', 'choice', 'redundant', 'customItem'];
  return (
    <details className="hand-edits">
      <summary>
        Ручні правки — {debt.length}
        {all.length > debt.length ? ` (+${all.length - debt.length} власних предметів)` : ''}
      </summary>
      <ul>
        {[...all]
          .sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict))
          .map((h, i) => (
            <li key={i} className={h.verdict}>
              <b>{VERDICT[h.verdict]}</b> · {h.text}
            </li>
          ))}
      </ul>
    </details>
  );
}

/**
 * One character, as the GM needs them at the table: how much they can still take, what
 * they roll, what they have left to spend. The computed numbers come from the server,
 * the spent ones from live state, and the two are kept visibly apart — a pool always
 * reads "left of max", never a bare number nobody can check.
 */
export function Card({
  slug,
  state,
  sheet,
  conditionChoices,
  setConditions,
  companion,
  setEffects,
  items,
  useItem,
  useFeature: spendFeature, // renamed: a name that starts with "use" is a hook's
  party = [],
  scene: sceneOn,
  setInspiration,
  giveItems,
  setAlignment,
  changeHp,
  writeChoice,
  askPlayer,
  asked = [],
}: {
  slug: string;
  state: CharacterState;
  sheet: SheetSummary | undefined;
  /** Write a choice owed by the sheet into the character's file (F-135). Absent — only shown. */
  writeChoice?: (choice: RawChoice) => void;
  /** Send an owed choice to the player's phone (F-138), and the ones already sent. */
  askPlayer?: (gap: ChoiceGap) => void;
  asked?: string[];
  /** What the scene puts on everyone right now (F-086) — the same list for each card. */
  scene?: HolotableEffect[];
  /** The book's conditions to pick from, and how to set the list (F-056). Absent — read only. */
  conditionChoices?: string[];
  setConditions?: (list: string[]) => void;
  /** The character's companion, its state, and how to change it (F-039). */
  companion?: { summary: CompanionSummary; state: CharacterState; change: (changes: CharacterState) => void };
  /** Put effects on and take them off (F-065). Absent — the effects are only shown. */
  setEffects?: (list: HolotableEffect[]) => void;
  /** Homebrew items the character carries that give effects (F-066). */
  items?: HomebrewItem[];
  /** The GM puts an item's effects on, without using one up (F-067). */
  useItem?: (item: HomebrewItem) => void;
  /** The GM puts a feature's effect on this character and the allies picked (F-069). */
  useFeature?: (feature: string, allies: string[]) => void;
  /** Everyone else in the party, for picking allies within range. */
  party?: string[];
  /** The GM gives or takes inspiration (F-097). Absent — only the star is shown. */
  setInspiration?: (on: boolean) => void;
  /** The GM opens "give a thing" for this character (F-158). Absent — no button. */
  giveItems?: () => void;
  /** The GM sets the character's alignment (F-115). Absent — the scale is not shown. */
  setAlignment?: (score: number) => void;
  /** The GM changes hit points (F-116). Absent — the numbers are only shown. */
  changeHp?: (changes: CharacterState) => void;
}): JSX.Element {
  const term = useTerm();
  const conditions = (Array.isArray(state.conditions) ? state.conditions : []) as string[];
  const lost = asNumber(state.hitPointsLost);
  const temporary = asNumber(state.temporaryHitPoints);
  const exhaustion = asNumber(state.exhaustion);

  if (sheet === undefined) {
    // The server has not sent the sheets yet, or there is no source export for this
    // character. Say so rather than drawing an empty card.
    return (
      <article className="card">
        <h3>{name(slug)}</h3>
        <p className="hint">Обчислені числа ще не прийшли від сервера…</p>
      </article>
    );
  }

  const left = Math.max(0, sheet.maxHitPoints - lost);
  const share = sheet.maxHitPoints === 0 ? 0 : left / sheet.maxHitPoints;
  const hpClass = left === 0 ? 'hp down' : share <= 0.25 ? 'hp low' : share <= 0.5 ? 'hp half' : 'hp';

  return (
    <article className={`card${left === 0 ? ' is-down' : ''}`} style={nebulaStyle(asAlignment(state.holotableAlignment))}>
      <h3>
        {name(slug)}
        {state.hasInspiration === true && <span className="inspiration" title="Натхнення">★</span>}
        {setInspiration !== undefined && (
          <button type="button" className="inspire" onClick={() => setInspiration(state.hasInspiration !== true)}>
            {state.hasInspiration === true ? 'забрати натхнення' : 'дати натхнення'}
          </button>
        )}
        {giveItems !== undefined && (
          <button type="button" className="inspire give-plus" onClick={giveItems} title="Видати або забрати річ" aria-label={`Речі: видати або забрати — ${name(slug)}`}>
            + річ
          </button>
        )}
        {sheet.warnings.length > 0 && (
          <span className="warn" title={sheet.warnings.join('\n')}>
            ⚠ {sheet.warnings.length}
          </span>
        )}
      </h3>
      <p className="line">
        {sheet.classes === undefined
          ? sheet.line
          : [
              ...(sheet.species === null ? [] : [term('species', sheet.species)]),
              sheet.classes
                .map((c) => `${term('class', c.name)} ${c.levels}${c.archetype === undefined ? '' : ` · ${term('archetype', c.archetype)}`}`)
                .join(' / '),
            ].join(' · ')}
      </p>
      <ChoiceGaps gaps={sheet.choices ?? []} who={name(slug)} asked={asked} {...(writeChoice === undefined ? {} : { write: writeChoice })} {...(askPlayer === undefined ? {} : { ask: askPlayer })} />
      <NextLevels gains={sheet.nextLevels ?? []} term={term} />
      {writeChoice !== undefined && (sheet.nextLevels ?? []).length > 0 && (
        <p className="level-up-link">
          <a className="button-like" href={`/?as=gm&view=level&who=${encodeURIComponent(slug)}`}>
            Підняти рівень
            <small>{sheet.choices?.some((g) => g.kind === 'unspent-level') === true ? 'є нерозподілений рівень' : 'вибори рівня й запис у лист'}</small>
          </a>
        </p>
      )}

      {changeHp !== undefined && <HitPointControls state={state} max={sheet.maxHitPoints} change={changeHp} />}

      {setAlignment !== undefined && (
        <AlignmentScale score={asAlignment(state.holotableAlignment) ?? 0} force={usesForce(sheet)} set={setAlignment} />
      )}

      <div className="big">
        <span className={hpClass}>
          <b>{left}</b>
          <small>
            з <Why sheet={sheet} what="hitPoints" signedTotal={false}>{sheet.maxHitPoints}</Why> ХП
            {temporary > 0 ? ` +${temporary}` : ''}
          </small>
        </span>
        <span>
          <b><Why sheet={sheet} what="armorClass" signedTotal={false}>{sheet.armorClass}</Why></b>
          <small>КБ</small>
        </span>
        <span>
          <b><Why sheet={sheet} what="initiative" signedTotal>{signed(sheet.initiative)}</Why></b>
          <small>ініціатива</small>
        </span>
        <span>
          <b><Why sheet={sheet} what="passivePerception" signedTotal={false}>{sheet.passivePerception}</Why></b>
          <small>пас. увага</small>
        </span>
      </div>

      {scoreNotes(sheet).map((note) => <p key={note} className="score-note">{note}</p>)}
      <table className="abilities">
        <tbody>
          <tr>
            {ABILITY_SHORT.map(({ key, label }) => (
              <th key={key}>{label}</th>
            ))}
          </tr>
          <tr>
            {ABILITY_SHORT.map(({ key }) => (
              <td key={key}>
                <Why sheet={sheet} what={`ability:${key}`} signedTotal={false}>
                  {signed(sheet.abilityModifiers[key] ?? 0)}
                </Why>
              </td>
            ))}
          </tr>
          <tr className="saves">
            {ABILITY_SHORT.map(({ key }) => (
              <td key={key}>
                <Why sheet={sheet} what={`save:${key}`} signedTotal>
                  {signed(sheet.savingThrows[key] ?? 0)}
                </Why>
                <RollMode mode={sheet.rollModes?.[`save:${key}`]} why={sheet.rollModeWhy?.[`save:${key}`]} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <div className="pools">
        {sheet.forcePoints !== undefined && (
          <Pool
            label="Сила"
            left={Math.max(0, sheet.forcePoints.max - asNumber(state.forcePointsUsed))}
            max={sheet.forcePoints.max}
            note={
              sheet.forcePoints.dcLight === sheet.forcePoints.dcDark
                ? `DC ${sheet.forcePoints.dcLight}`
                : `DC ${sheet.forcePoints.dcLight}/${sheet.forcePoints.dcDark}`
            }
          />
        )}
        {sheet.techPoints !== undefined && (
          <Pool
            label="Техніка"
            left={Math.max(0, sheet.techPoints.max - asNumber(state.techPointsUsed))}
            max={sheet.techPoints.max}
            note={`DC ${sheet.techPoints.dc}`}
          />
        )}
        {sheet.superiority !== undefined && (
          <Pool
            label="Суперіориті"
            left={Math.max(0, sheet.superiority.quantity - asNumber(state.superiorityDiceUsed))}
            max={sheet.superiority.quantity}
            note={sheet.superiority.size}
          />
        )}
        {sheet.hitDice.map((d) => (
          <Pool
            key={d.size}
            label="Кубики ХП"
            left={Math.max(0, d.count - usedOf(state.hitDiceUsed, d.size))}
            max={d.count}
            note={d.size}
          />
        ))}
        {exhaustion > 0 && <Pool label="Виснаження" left={exhaustion} max={6} note="рівнів" />}
      </div>

      {sheet.attacks.length > 0 && (
        <ul className="attacks">
          {sheet.attacks.map((a, i) => (
            <li key={a.name}>
              <span className="what"><TermLink kind="weapon" english={a.name}>{term('weapon', a.name)}</TermLink></span>
              <span className="hit">
                <Why sheet={sheet} what={`attack:${i}`} signedTotal>{signed(a.toHit)}</Why>
                <RollMode mode={sheet.rollModes?.[`attack:${i}`]} why={sheet.rollModeWhy?.[`attack:${i}`]} />
              </span>
              <span className="dmg">
                {a.damageType === undefined ? a.damage : (
                  <>
                    {a.damageDice} <TermLink kind="damage" english={a.damageType}>{term('damage', a.damageType)}</TermLink>
                  </>
                )}
                {/* The magazine, so the GM sees an empty blaster before the player says so
                    (F-181). The card shows it; pressing belongs to the player. */}
                <Magazine row={ammoOf(sheet.attacks, state.holotableAmmoUsed).find((m) => m.weapon === a.name)} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {sheet.maneuvers.length > 0 && (
        <ul className="maneuvers">
          {sheet.maneuvers.map((m) => (
            <li key={m.name}>
              <span className="what"><TermLink kind="maneuver" english={m.name}>{term('maneuver', m.name)}</TermLink></span>
              <span className="cost">{m.cost === 0 ? '—' : `${m.cost} куб.`}</span>
              {m.saveDC !== null && <span className="dc">DC {m.saveDC}</span>}
            </li>
          ))}
        </ul>
      )}

      <HandEdits sheet={sheet} />

      {(sheet.skills?.length ?? 0) > 0 && (
        <details className="skills">
          <summary>Навички</summary>
          <ul>
            {sheet.skills.map((k) => (
              <li key={k.name} className={k.proficiency === 'none' ? undefined : 'proficient'}>
                <span className="what"><TermLink kind="skill" english={k.name}>{term('skill', k.name)}</TermLink></span>
                <Why sheet={sheet} what={`skill:${k.name}`} signedTotal>{signed(k.modifier)}</Why>
                <RollMode mode={sheet.rollModes?.[`skill:${k.name}`]} why={sheet.rollModeWhy?.[`skill:${k.name}`]} />
              </li>
            ))}
          </ul>
        </details>
      )}

      {left === 0 && (
        <p className="down-line">
          Без свідомості · {deathSavesText(state)}
          {/* Not healed, a stable creature regains 1 hit point after 1d4 hours (F-117). */}
          {changeHp !== undefined && deathSavesOf(state).successes >= DEATH_SAVES_LIMIT && (
            <button type="button" className="wake" onClick={() => changeHp({ hitPointsLost: sheet.maxHitPoints - 1, deathSaves: { successes: 0, failures: 0 } })}>
              минуло 1d4 години → 1 ХП
            </button>
          )}
        </p>
      )}
      {companion !== undefined && <CompanionBlock {...companion} />}
      {companion !== undefined && writeChoice !== undefined && companion.summary.canLevel === true && (
        <p className="level-up-link">
          <a className="button-like" href={`/?as=gm&view=level&who=${encodeURIComponent(companion.summary.slug)}&companion=1`}>
            Рівень {companion.summary.name}
            <small>рівень {companion.summary.level ?? '?'} — є що заповнити</small>
          </a>
        </p>
      )}
      <Effects
        list={(Array.isArray(state.holotableEffects) ? state.holotableEffects : []) as HolotableEffect[]}
        weapons={sheet.attacks}
        {...(sceneOn === undefined ? {} : { scene: sceneOn })}
        {...(setEffects === undefined ? {} : { set: setEffects })}
        {...(items === undefined ? {} : { items })}
        {...(state.holotableItemsUsed === undefined ? {} : { used: state.holotableItemsUsed })}
        {...(useItem === undefined ? {} : { use: useItem })}
        spend={false}
      />
      {spendFeature !== undefined && (sheet?.featureEffects ?? []).map((f) => (
        <FeatureButton
          key={f.feature}
          feature={f}
          allies={party.filter((p) => p !== slug)}
          use={(allies) => spendFeature(f.feature, allies)}
          {...(() => {
            // How many uses are left, right here on the card (F-174): the GM presses this
            // button, and the press is what spends one.
            const counted = (sheet?.limitedFeatures ?? []).find((l) => l.name === f.feature);
            return counted === undefined ? {} : { left: usesLeft(counted, state), total: counted.total };
          })()}
        />
      ))}
      <ExhaustionLine level={exhaustion} />
      {setConditions !== undefined ? (
        <Conditions list={conditions} choices={conditionChoices ?? []} set={setConditions} />
      ) : (
        conditions.length > 0 && (
          <p className="conditions">
            {conditions.map((c, i) => (
              <span key={c}>
                {i > 0 && ', '}
                <TermLink kind="condition" english={c}>{term('condition', c)}</TermLink>
              </span>
            ))}
          </p>
        )
      )}
    </article>
  );
}

function Pool({
  label,
  left,
  max,
  note,
}: {
  label: string;
  left: number;
  max: number;
  note: string;
}): JSX.Element {
  return (
    <span className={`pool${left === 0 ? ' empty' : ''}`}>
      <small>{label}</small>
      <b>
        {left}<i>/{max}</i>
      </b>
      <small className="note">{note}</small>
    </span>
  );
}

function Indicator({ snapshot }: { snapshot: Snapshot }): JSX.Element {
  return (
    <>
      <Link snapshot={snapshot} />
      {snapshot.pending > 0 && (
        <p className="conn waiting">
          не надіслано: {snapshot.pending} — дійде, щойно буде звʼязок
        </p>
      )}
    </>
  );
}

function Link({ snapshot }: { snapshot: Snapshot }): JSX.Element {
  const z = snapshot.connection;
  switch (z.status) {
    case 'online':
      return <p className="conn good">підключено</p>;
    case 'connecting':
      return <p className="conn waiting">підключаюсь…</p>;
    case 'dropped':
      return (
        <p className="conn bad">
          звʼязок обірвано, пробую знову за {Math.round(z.afterMs / 100) / 10} с
        </p>
      );
    case 'cut':
      return <p className="conn bad">звʼязку немає — обірвано в демо</p>;
    case 'error':
      return <p className="conn bad">помилка: {z.text}</p>;
  }
}
