// Messages between the server and the clients.
// For now only connection: roles, who is online. Game state arrives with the event
// log (F-019) — event types will appear here then, shared by both sides too.

/** The role a client connected with. Taken from the URL: ?as=gm or ?as=player */
export type Role = 'gm' | 'player';

/** Who is connected right now — everyone sees this, GM and players alike. */
export interface Client {
  id: string;
  role: Role;
  /** Character slug for a player: krinzh-dor, sandra-vong… The GM has none. */
  character?: string;
  /** When they connected, ms. Needed to keep the list stably sorted. */
  since: number;
}

/** Client → server. The first thing a client sends after opening the socket. */
export interface Hello {
  type: 'hello';
  role: Role;
  character?: string;
}

/**
 * GM → server: the party takes a rest. One message, the whole table, because at the
 * table it is one announcement — not five people each pressing a button.
 */
export interface Rest {
  type: 'rest';
  kind: 'short' | 'long';
}

/**
 * GM → server: the session is over (F-024). The server commits state/ to git and opens
 * the next session log. Character state carries over unchanged.
 */
export interface CloseSession {
  type: 'close-session';
}

/** GM → server: set one glossary word (F-033). An empty value removes the entry. */
export interface GlossarySet {
  type: 'glossary-set';
  key: string;
  value: string;
}

/** GM → server: find terms anywhere in the compendium, to add them to the glossary (F-052). */
export interface GlossarySearch {
  type: 'glossary-search';
  q: string;
}

/** GM → server: propose enemies for a fight of this difficulty (F-079). */
export interface GenerateEncounter {
  type: 'generate-encounter';
  /** 'warmup' | 'normal' | 'hard' | 'deadly'; anything else is refused. */
  difficulty: string;
  /** Another idea from the same budget. Absent means "pick one". */
  seed?: number;
  /** A theme key: who shows up (F-080). Absent or unknown means the whole bestiary. */
  theme?: string;
  /** What winning means, beyond killing everyone (F-080). Absent means 'destroy'. */
  goal?: string;
  /** Press the party's weak spot on purpose instead of avoiding it (F-081). */
  challenge?: boolean;
  /** A space encounter (F-082): the party's ship against enemy ships, not creatures. */
  space?: boolean;
}

/**
 * Server → the GM who asked: what it would put against the party, and why (F-079).
 * A proposal only — nothing is in the fight until the GM puts it there.
 */
export interface EncounterProposal {
  type: 'encounter-proposal';
  difficulty: string;
  seed: number;
  /** The theme and goal this proposal was built for (F-080). */
  theme: string;
  goal: string;
  /** What winning means at the table, in the GM's language. */
  goalNote: string;
  /** What this party cannot do right now, in the GM's language (F-081). */
  gaps: { key: string; uk: string }[];
  /** Whether the GM asked to press those holes instead of avoiding them. */
  challenge: boolean;
  budget: {
    rounds: number;
    enemyHitPoints: number;
    enemyDamagePerRound: number;
    hitPointsAtStake: number;
    notes: string[];
  };
  party: {
    standing: number;
    hitPointsNow: number;
    hitPointsMax: number;
    damagePerRound: number;
    armorClassAverage: number;
    freshness: number;
    explain: Explanation;
  };
  /** Null when the bestiary has nothing that fits — said out loud, not hidden. */
  encounter: {
    groups: {
      key: string;
      name: string;
      count: number;
      hitPointsEach: number;
      armorClass: number;
      challenge: string;
      damagePerRoundEach: number;
      /** In space (F-082): the size and tier to add it by — what "enemy-ships-add" takes. */
      ship?: { size: EnemyShipSize; tier: number };
    }[];
    hitPoints: number;
    damagePerRound: number;
    fit: { hitPoints: number; damage: number };
    why: string;
    notes: string[];
  } | null;
  /** In space (F-082): whose ship stands for the party. Absent on the ground. */
  space?: { ship: string; name: string };
}

export type ToServer =
  | Hello
  | RawChoiceMessage
  | RawUndoMessage
  | LevelCallStart
  | LevelDraft
  | LevelConfirm
  | LevelCancel
  | AskPlayer
  | AnswerQuestion
  | Intent
  | Rest
  | CloseSession
  | GlossarySet
  | GlossarySearch
  | GenerateEncounter
  | ThrowItem
  | ThrowDone
  | CombatStart
  | CombatRoll
  | CombatTurn
  | CombatNote
  | CombatEnd
  | CountsSet
  | EnemiesAdd
  | EnemyShipsAdd
  | EnemyDamage
  | EnemyRemove
  | EnemyConditions
  | EnemyEffects
  | AttackRoll
  | TurnDone
  | DeathSave
  | UseItem
  | DropItem
  | HomebrewSet
  | UseFeature
  | HandoutSend
  | HandoutWithdraw
  | ChatSend
  | NpcSet
  | NpcUse
  | NpcUseUndo
  | NpcRemove
  | NpcsClear
  | WeatherSet
  | WeatherRoll
  | ShipDamage
  | ShipSet
  | ShipTurn
  | ShipDestructionSave
  | ShipPower
  | CrewSet;

/** Server → client. Answer to a greeting: your id and the full list of connected clients. */
export interface Welcome {
  type: 'welcome';
  me: string;
  clients: Client[];
  /** Number of the session being played: the NN in state/events/session-NN.jsonl. */
  session: number;
  /** Present when this is the four-screen demo: nothing here touches real sessions. */
  demo?: boolean;
}

/** What happened to the git commit when a session was closed. */
export type SessionSave =
  | { saved: true; commit: string }
  | { saved: false; reason: string };

/**
 * The one file the owner takes away with him (F-180). Written even when the commit
 * failed — a failed commit is exactly when this file is the only copy there is.
 */
export type SessionBundle =
  | { made: true; file: string; bytes: number; files: number }
  | { made: false; reason: string };

/**
 * Server → everyone: a session was closed and the next one opened. The session is
 * closed even when git failed — the log has already rolled over — and `save` says
 * honestly whether the commit happened.
 */
export interface SessionClosed {
  type: 'session-closed';
  closed: number;
  opened: number;
  /** How many events the closed session holds. */
  events: number;
  save: SessionSave;
  /** F-180: the one file with all of state/, and where it lies. */
  bundle?: SessionBundle;
}

/** Server → everyone. Someone connected or dropped — here is the new list. */
export interface ClientList {
  type: 'clients';
  clients: Client[];
}

/** Server → client. The greeting made no sense, or the role is unknown. */
export interface ErrorMessage {
  type: 'error';
  text: string;
}

export type FromServer =
  | EncounterProposal
  | Welcome
  | ClientList
  | ErrorMessage
  | FullState
  | EventHappened
  | Sheets
  | Refusal
  | SessionClosed
  | Ack
  | GlossaryMessage
  | History
  | GlossaryIndex
  | Briefs
  | GlossaryFound
  | CombatMessage
  | CountsMessage
  | FightSummaryMessage
  | CompanionsMessage
  | HomebrewMessage
  | HomebrewFileMessage
  | HandoutsMessage
  | NpcsMessage
  | SceneNotesMessage
  | WeatherMessage
  | ShipsMessage
  | RoleCardMessage
  | RestedMessage
  | RawNotesMessage
  | SheetProblemsMessage
  | LevelCallMessage
  | QuestionsMessage
  | ProfilesMessage
  | ChatMessagesMessage
  | HotMessage;

// ─────────────────────────────────────────────────────────────────────────────
// Events (ADR 0002). The event log is the single source of truth. Lines are only appended.
// ─────────────────────────────────────────────────────────────────────────────

/** Character state fields changeable at the table. The rest go through level-up. */
export const STATE_FIELDS = [
  'hitPointsLost',
  'temporaryHitPoints',
  'forcePointsUsed',
  'techPointsUsed',
  'superiorityDiceUsed',
  'exhaustion',
  'hasInspiration',
  'conditions',
  'hitDiceUsed',
  'deathSaves',
  // Ours, not sw5e.com's — so in the holotable namespace (ADR 0001). F-065.
  'holotableEffects',
  // How many of each item are used up, by the item's key (F-067). The sheet's own
  // quantity stays as sw5e.com wrote it; what is left is that, plus what the GM added,
  // minus this. Since F-104 it counts any item, not only homebrew ones.
  'holotableItemsUsed',
  // What the GM gave the character at the table, by the item's name (F-104).
  'holotableItemsAdded',
  // The character's alignment (F-115), the book's Force Alignment score: Light is
  // positive, Dark negative, from -100 to 100. Set by the GM only.
  'holotableAlignment',
  // Credits the GM gave and took at the table (F-159), each counted up from zero. The
  // balance is the sheet's own credits (as sw5e.com wrote them) plus given minus taken.
  'holotableCreditsGiven',
  'holotableCreditsTaken',
  // What is worn and what is taken off at the table (F-176), by the item's key: 1 worn,
  // 0 off. The sheet's own "equipped" is where it starts; this is what the table changed
  // since, and the armour class is computed from both (never stored — ADR 0003).
  'holotableWorn',
  // Uses spent of a feature that the books count, by the feature's name (F-174): rage,
  // Force Shield, an instinct. How many there are is the book's number, worked out from
  // the class table or the feature's own text — never stored (ADR 0003); this is only
  // what was spent at the table, and a rest sets it back.
  'holotableFeatureUses',
  // Shots fired out of the weapon's magazine, by the weapon's name (F-181). What is left
  // is the book's "reload N" minus this; reloading sets it back to zero. The magazine
  // size itself is never stored — it is the weapon's own property (ADR 0003).
  'holotableAmmoUsed',
] as const;

/** The reference's lists for the GM's tabs (F-122). */
export type CatalogKind = 'monsters' | 'items' | 'powers';

/** One entry of such a list: what it is in a line, and the fields its filters use. */
export interface CatalogRow {
  /** The reference's content type, for the link into it. */
  type: string;
  key: string;
  name: string;
  line: string;
  facets: Record<string, string | number>;
}

/** The ends of the Force Alignment scale (variant rule `rule/force-alignment`). */
export const ALIGNMENT_LIMIT = 100;

/**
 * The range a numeric state field may hold once a change has been rebased (F-166).
 *
 * Everything the table counts goes up from zero — hit points lost, points spent,
 * exhaustion — so a difference applied to a newer state must never push it below zero.
 * Alignment is the single exception, and it is not a corner case: Dark is negative by
 * design (F-115), the book's scale runs from one end to the other through zero, and
 * `checkChanges` has always accepted the whole range. `rebase` used to floor every
 * number at zero, so each step towards the dark side landed on Balanced and stayed
 * there — the owner's session of 13.12.2026 has the trail of it in the log.
 */
export function rangeOf(field: StateField): { min: number; max: number | null } {
  return field === 'holotableAlignment'
    ? { min: -ALIGNMENT_LIMIT, max: ALIGNMENT_LIMIT }
    : { min: 0, max: null };
}

/** The score as the book writes it: "Light 35", "Dark 40", "Balanced" (F-115). */
export function alignmentWords(score: number): string {
  if (score === 0) return 'Balanced';
  return score > 0 ? `Light ${score}` : `Dark ${-score}`;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'] as const;

/**
 * The tier the score has reached, from the book's Force Alignment table (F-115): below
 * 10 points — Balanced; then every 10 points a tier, Minor and Major in turn, Tier I to V;
 * at 100 — Luminous Being or Dark Entity. In Ukrainian and as the book says it.
 */
export function alignmentTier(score: number): { uk: string; en: string } {
  const points = Math.min(ALIGNMENT_LIMIT, Math.abs(score));
  if (points < 10) return { uk: 'Рівновага', en: 'Balanced' };
  const light = score > 0;
  if (points === ALIGNMENT_LIMIT) return light ? { uk: 'Сяйна істота', en: 'Luminous Being' } : { uk: 'Темна сутність', en: 'Dark Entity' };
  const step = Math.floor(points / 10);
  const roman = ROMAN[Math.ceil(step / 2) - 1] ?? 'V';
  const major = step % 2 === 0;
  return {
    uk: `${major ? 'Велика' : 'Мала'} ${light ? 'доброчесність' : 'зіпсованість'} ${roman}`,
    en: `${major ? 'Major' : 'Minor'} ${light ? 'Benevolence' : 'Corruption'} Tier ${roman}`,
  };
}

export type StateField = (typeof STATE_FIELDS)[number];

/**
 * Spent hit dice, per die size: {"d8": 1}. The sw5e.com format keeps them as a map
 * because a multiclass character has dice of several sizes (ADR 0001: kept as is).
 */
export type HitDiceUsed = Record<string, number>;

/** The values these fields can take. */
export type StateValue = number | boolean | string[] | HitDiceUsed | HolotableEffect[];

/**
 * An effect on a character right now (F-065): who or what gave it, which number or roll
 * it touches, by how much — or advantage/disadvantage — and when it ends.
 */
export interface HolotableEffect {
  id: string;
  /** What gave it, as the GM says it: an item's name, a power's name. */
  source: string;
  /**
   * A breakdown key (F-042): "ability:Dexterity", "skill:Persuasion", "save:Wisdom",
   * "armorClass", "initiative", "attacks" — or, narrower than every attack (F-083),
   * "attack:ranged", "attack:melee", "attack:<weapon name>".
   */
  target: string;
  bonus?: number;
  mode?: 'advantage' | 'disadvantage';
  /**
   * When it ends by itself: with the fight, with a rest, after some rounds, at the start
   * of the character's next turn — or only when someone takes it off.
   */
  until: 'fight' | 'short-rest' | 'long-rest' | 'manual' | 'rounds' | 'next-turn';
  /** For `until: 'rounds'`: how many rounds it lasts (F-067). */
  rounds?: number;
  /**
   * For `until: 'rounds'`, put on during a fight: the round whose start ends it. Put on
   * outside a fight, it has none and ends with the next fight. For `until: 'next-turn'`:
   * the round of that next turn.
   */
  endsAtRound?: number;
  /** For `until: 'next-turn'`: whose turn ends it, at its start, in `endsAtRound` (F-074). */
  endsOnTurnOf?: string;
}

const ABILITY_NAMES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
const SKILL_NAMES = [
  'Acrobatics', 'Animal Handling', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Investigation', 'Lore',
  'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Piloting', 'Sleight of Hand', 'Stealth',
  'Survival', 'Technology',
];

/**
 * Attack targets that name no weapon (F-083): every attack, every ranged one, every
 * melee one. One weapon is named instead as `attack:<weapon name>`, which no list can
 * hold because the weapons differ from character to character.
 */
export const ATTACK_TARGETS: string[] = ['attacks', 'attack:ranged', 'attack:melee'];

/** Every target an effect may have, apart from one named weapon (F-083). */
export const EFFECT_TARGETS: string[] = [
  ...ABILITY_NAMES.map((a) => `ability:${a}`),
  ...ABILITY_NAMES.map((a) => `save:${a}`),
  ...SKILL_NAMES.map((k) => `skill:${k}`),
  'armorClass', 'initiative', ...ATTACK_TARGETS,
];

/** The target of an effect on one named weapon (F-083): "Bowcaster" -> "attack:Bowcaster". */
export const weaponTarget = (weapon: string): string => `attack:${weapon.trim()}`;

/** The weapon a target names, or null when it names none: every attack, ranged, melee. */
export function targetWeapon(target: string): string | null {
  if (!target.startsWith('attack:')) return null;
  const weapon = target.slice('attack:'.length).trim();
  return weapon === '' || weapon === 'ranged' || weapon === 'melee' ? null : weapon;
}

/**
 * Whether a target is one the app knows. A weapon's name cannot be checked against a
 * list — the GM picks it from the character's own weapons, so the screen offers only
 * what that character carries, and a name that matches nothing simply changes nothing.
 */
export function isEffectTarget(target: string): boolean {
  if (EFFECT_TARGETS.includes(target)) return true;
  const weapon = targetWeapon(target);
  return weapon !== null && weapon.length <= 120;
}

export const MAX_EFFECTS = 20;

export function checkEffects(value: unknown): string | null {
  if (!Array.isArray(value)) return 'ефекти — список';
  if (value.length > MAX_EFFECTS) return `ефектів не більше ${MAX_EFFECTS}`;
  const ids = new Set<string>();
  for (const v of value) {
    if (typeof v !== 'object' || v === null) return 'ефект — обʼєкт';
    const e = v as Record<string, unknown>;
    if (typeof e['id'] !== 'string' || e['id'] === '' || ids.has(e['id'])) return 'у ефекту немає власного id';
    ids.add(e['id']);
    if (typeof e['source'] !== 'string' || e['source'].trim() === '' || e['source'].length > 60) return 'джерело ефекту — від 1 до 60 знаків';
    if (typeof e['target'] !== 'string' || !isEffectTarget(e['target'])) return 'на що діє ефект — не зрозуміло';
    const bonus = e['bonus'];
    const mode = e['mode'];
    if (bonus === undefined && mode === undefined) return 'ефект мусить дати число або перевагу/недолік';
    if (bonus !== undefined && (typeof bonus !== 'number' || !Number.isInteger(bonus) || bonus === 0 || Math.abs(bonus) > 20)) {
      return 'бонус ефекту — ціле число від −20 до 20, не нуль';
    }
    if (mode !== undefined && mode !== 'advantage' && mode !== 'disadvantage') return 'перевага чи недолік — одне з двох';
    if (!['fight', 'short-rest', 'long-rest', 'manual', 'rounds', 'next-turn'].includes(String(e['until']))) return 'до коли діє ефект — не зрозуміло';
    const whose = e['endsOnTurnOf'];
    if (whose !== undefined && (typeof whose !== 'string' || whose === '' || whose.length > 80)) return 'чий хід закінчує ефект — не зрозуміло';
    const rounds = e['rounds'];
    if (e['until'] === 'rounds' && (typeof rounds !== 'number' || !Number.isInteger(rounds) || rounds < 1 || rounds > 100)) {
      return 'скільки раундів діє ефект — ціле число від 1 до 100';
    }
    const ends = e['endsAtRound'];
    if (ends !== undefined && (typeof ends !== 'number' || !Number.isInteger(ends) || ends < 1)) return 'раунд кінця ефекту — ціле число';
  }
  return null;
}

export const ABILITY_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура', Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

/**
 * An effect's target in the words the screen shows: an ability, a save, a skill, armour
 * class, attacks — all of them, the ranged ones, the melee ones, or one weapon (F-083).
 */
export function effectTargetText(
  target: string,
  skill: (english: string) => string = (x) => x,
  weapon: (english: string) => string = (x) => x,
): string {
  const [kind, name = ''] = target.split(':');
  if (kind === 'ability') return ABILITY_UK[name] ?? name;
  if (kind === 'save') return `сейв: ${ABILITY_UK[name] ?? name}`;
  if (kind === 'skill') return skill(name);
  const named = targetWeapon(target);
  if (named !== null) return `атака: ${weapon(named)}`;
  return ({
    armorClass: 'КБ', initiative: 'ініціатива', attacks: 'усі атаки',
    'attack:ranged': 'далекобійні атаки', 'attack:melee': 'рукопашні атаки',
  } as Record<string, string>)[target] ?? target;
}

export const UNTIL_TEXT: Record<HolotableEffect['until'], string> = {
  fight: 'до кінця бою',
  'short-rest': 'до відпочинку',
  'long-rest': 'до довгого відпочинку',
  manual: 'поки не знімуть',
  rounds: 'кілька раундів',
  'next-turn': 'до наступного ходу',
};

/** A number of rounds with the noun in the right Ukrainian plural form. */
export const roundsText = (n: number): string => {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  return `${n} ${!teen && last === 1 ? 'раунд' : !teen && last >= 2 && last <= 4 ? 'раунди' : 'раундів'}`;
};

/** Until when, in words — for rounds with the round it ends at, once that is known. */
export function untilText(e: Pick<HolotableEffect, 'until' | 'rounds' | 'endsAtRound'>): string {
  if (e.until === 'next-turn') return e.endsAtRound === undefined ? UNTIL_TEXT[e.until] : `до наступного ходу (раунд ${e.endsAtRound})`;
  if (e.until !== 'rounds') return UNTIL_TEXT[e.until];
  const n = roundsText(e.rounds ?? 1);
  return e.endsAtRound === undefined ? `на ${n}` : `на ${n}, до раунду ${e.endsAtRound}`;
}

/** One effect in one line: its source, its target, what it gives and until when. */
export function effectText(
  e: HolotableEffect,
  skill?: (english: string) => string,
  weapon?: (english: string) => string,
): string {
  const what = e.bonus !== undefined ? `${e.bonus > 0 ? '+' : ''}${e.bonus}` : e.mode === 'advantage' ? 'перевага' : 'недолік';
  return `${e.source}: ${effectTargetText(e.target, skill, weapon)} ${what} · ${untilText(e)}`;
}

/**
 * A homebrew item a character carries that gives effects (F-066): from the owner's file
 * state/homebrew/items.json, matched by name with the sheet's equipment.
 */
/**
 * Where a thing is worn or held (F-148). sw5e.com knows only "equipped": worn or not,
 * so two blasters, a visor and a comlink are all the same word to it. The slots below
 * are ours; an item says which one it takes, and the sheet shows what is taken.
 *
 * Both forearms and both hands are listed apart on purpose: a comlink on one and a
 * shield generator on the other is the ordinary case at this table.
 */
export const SLOTS: { key: string; uk: string }[] = [
  { key: 'right-hand', uk: 'права рука' },
  { key: 'left-hand', uk: 'ліва рука' },
  { key: 'body', uk: 'тіло (броня чи одяг)' },
  { key: 'head', uk: 'голова (візор, шолом)' },
  { key: 'right-arm', uk: 'праве передпліччя' },
  { key: 'left-arm', uk: 'ліве передпліччя' },
  { key: 'belt', uk: 'пояс' },
  { key: 'back', uk: 'спина' },
];

export const slotName = (key: string): string => SLOTS.find((slot) => slot.key === key)?.uk ?? key;

/** One slot of one character: what stands in it, and whether two things want it at once. */
export interface SlotRow {
  slot: string;
  uk: string;
  items: string[];
  /** Two items in one slot: the app says so instead of choosing for the player. */
  conflict: boolean;
}

/**
 * A thing that is thrown at the enemy (F-149): a grenade, a detonator, a thermal
 * charge. Everything here is what the GM reads out at the table — the app rolls
 * nothing (ADR 0007) and works nothing out: the player throws the dice, says the
 * number, the GM decides who it reaches.
 */
export interface ItemThrow {
  /** As the book writes it: "3d6", "5d6 kinetic" — shown, never rolled. */
  damage: string;
  /** Optional: a saving throw against it, as the GM will call for it. */
  save?: { ability: string; dc: number };
  /** Optional: how far it goes, in the owner's own words, as he types it. */
  area?: string;
}

/** One throw, as every screen sees it until the GM is done with it (F-149). */
export interface ThrownItem {
  character: string;
  item: string;
  round: number;
  /** The sum the person worked out and typed: the only number there is (ADR 0007). */
  total: number;
  damage: string;
  save?: { ability: string; dc: number };
  area?: string;
}

export interface HomebrewItem {
  name: string;
  quantity: number;
  /** The owner's one-line reminder of what it does. */
  note: string;
  /** Used up when used — a stimulant; or not — a bracelet (F-067). */
  consumable: boolean;
  effects: Omit<HolotableEffect, 'id' | 'source' | 'endsAtRound' | 'endsOnTurnOf'>[];
  /** Which slot this one takes when worn or held (F-148). Absent: it takes none. */
  slot?: string;
  /** Thrown at the enemy rather than used on oneself (F-149). */
  throw?: ItemThrow;
}

/** One homebrew item as the owner's file holds it, under its name (F-066, F-068). */
export interface HomebrewDef {
  note: string;
  consumable: boolean;
  effects: HomebrewItem['effects'];
  /** Which slot this one takes when worn or held (F-148). */
  slot?: string;
  /** Thrown at the enemy rather than used on oneself (F-149). */
  throw?: ItemThrow;
}

/**
 * Checks one item of the homebrew file and returns it clean — or what is wrong with it,
 * in words. The same check reads the file and guards the editor (F-068).
 */
export function checkHomebrewItem(name: string, raw: unknown): HomebrewDef | string {
  if (name.trim() === '' || name.length > 120) return 'назва предмета — від 1 до 120 знаків';
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'предмет — обʼєкт';
  const o = raw as Record<string, unknown>;
  const effects = o['effects'];
  // Checked the same way as an effect put on by hand, with a stand-in id and source.
  const asEffects = Array.isArray(effects) ? effects.map((e, i) => ({ ...(e as object), id: `check-${i}`, source: name })) : effects;
  const problem = checkEffects(asEffects);
  if (problem !== null) return problem;
  const slot = o['slot'];
  if (slot !== undefined && (typeof slot !== 'string' || !SLOTS.some((one) => one.key === slot))) {
    return `«slot» — один зі слотів: ${SLOTS.map((one) => one.key).join(', ')}`;
  }
  const thrown = o['throw'];
  if (thrown !== undefined) {
    if (typeof thrown !== 'object' || thrown === null || Array.isArray(thrown)) return '«throw» — обʼєкт';
    const t = thrown as Record<string, unknown>;
    if (typeof t['damage'] !== 'string' || t['damage'].trim() === '' || t['damage'].length > 60) {
      return 'шкода кидка — текст до 60 знаків, як у книзі: «3d6 energy»';
    }
    if (t['area'] !== undefined && (typeof t['area'] !== 'string' || t['area'].length > 60)) {
      return 'радіус — текст до 60 знаків';
    }
    const save = t['save'];
    if (save !== undefined) {
      if (typeof save !== 'object' || save === null || Array.isArray(save)) return '«save» — обʼєкт';
      const sv = save as Record<string, unknown>;
      if (typeof sv['ability'] !== 'string' || ABILITY_UK[sv['ability']] === undefined) {
        return `характеристика рятівного кидка — одна з: ${Object.keys(ABILITY_UK).join(', ')}`;
      }
      const dc = sv['dc'];
      if (typeof dc !== 'number' || !Number.isInteger(dc) || dc < 1 || dc > 30) return 'DC рятівного кидка — ціле від 1 до 30';
    }
  }
  // An item may earn its place by the slot it takes or by being thrown: a grenade
  // gives nobody a bonus, and a visor only sits on the head. Or it stays and works by
  // hand — a part in a weapon whose bonus the engine cannot count (F-152): its note
  // says what to apply.
  const byHand = o['consumable'] === false && typeof o['note'] === 'string' && o['note'].trim() !== '';
  if ((effects as unknown[]).length === 0 && slot === undefined && thrown === undefined && !byHand) {
    return 'у предмета немає ні ефекту, ні слота, ні кидка';
  }
  if (o['consumable'] !== undefined && typeof o['consumable'] !== 'boolean') return '«consumable» — true або false';
  if (o['note'] !== undefined && (typeof o['note'] !== 'string' || o['note'].length > 400)) return 'примітка — текст до 400 знаків';
  return {
    note: typeof o['note'] === 'string' ? o['note'].trim() : '',
    // Used up by default: most homebrew at this table is stimulants and cigarettes.
    consumable: (o['consumable'] as boolean | undefined) ?? true,
    effects: (effects as HolotableEffect[]).map(({ target, bonus, mode, until, rounds }) => ({
      target, until,
      ...(bonus === undefined ? {} : { bonus }),
      ...(mode === undefined ? {} : { mode }),
      ...(until === 'rounds' && rounds !== undefined ? { rounds } : {}),
    })),
    ...(typeof slot === 'string' ? { slot } : {}),
    ...(thrown === undefined ? {} : { throw: thrown as ItemThrow }),
  };
}

/** Player → server: a thing thrown at the enemy, with the sum the person rolled (F-149). */
export interface ThrowItem {
  type: 'throw-item';
  character: string;
  item: string;
  total: number;
}

export function parseThrowItem(data: unknown): ThrowItem | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'throw-item') return 'не кидок предмета';
  if (typeof o['character'] !== 'string' || o['character'] === '') return 'не вказано персонажа';
  if (typeof o['item'] !== 'string' || o['item'].trim() === '' || o['item'].length > 120) return 'не вказано предмета';
  const problem = checkDeclaredTotal(o['total']);
  if (problem !== null) return problem;
  return { type: 'throw-item', character: o['character'], item: o['item'].trim(), total: o['total'] as number };
}

/** GM → server: the throw is dealt with; take the note off the table (F-149). */
export interface ThrowDone {
  type: 'throw-done';
}

/** GM → server: write one item into the homebrew file, or delete it with `def: null` (F-068). */
export interface HomebrewSet {
  type: 'homebrew-set';
  name: string;
  def: HomebrewDef | null;
}

export function parseHomebrewSet(data: unknown): HomebrewSet | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'homebrew-set') return 'не зміна предмета';
  if (typeof o['name'] !== 'string') return 'назва предмета — текст';
  const name = o['name'].trim();
  if (o['def'] === null) return name === '' ? 'назва предмета — від 1 до 120 знаків' : { type: 'homebrew-set', name, def: null };
  const def = checkHomebrewItem(name, o['def']);
  return typeof def === 'string' ? def : { type: 'homebrew-set', name, def };
}

/** Server → GM: the whole homebrew file, and the names in the sheets it does not know yet (F-068). */
export interface HomebrewFileMessage {
  type: 'homebrew-file';
  items: Record<string, HomebrewDef>;
  /** Items in the party's custom equipment the file has no entry for. */
  candidates: string[];
}

/** Server → everyone on connect: each character's homebrew items with effects. */
export interface HomebrewMessage {
  type: 'homebrew';
  items: Record<string, HomebrewItem[]>;
  /** What is wrong with the file, in Ukrainian, if anything. */
  problems: string[];
}

/**
 * Effects still on now that the turn has moved: those counted in rounds end when their
 * round starts (F-067); those "until the next turn" end when that turn starts — or once
 * its round is over, if that fighter's turn never came (F-074).
 */
export function effectsAtRound(list: HolotableEffect[], round: number, turn: string | null = null): HolotableEffect[] {
  return list.filter((e) => {
    if (e.endsAtRound === undefined) return true;
    if (e.until === 'rounds') return round < e.endsAtRound;
    if (e.until === 'next-turn') return round < e.endsAtRound || (round === e.endsAtRound && turn !== e.endsOnTurnOf);
    return true;
  });
}

/** How an item's name is matched: the exports carry "Bracelet " with a trailing space. */
export const itemKey = (name: string): string => name.trim().toLowerCase();

/** How many of this item are left: the sheet's quantity less what was used (F-067). */
export function itemsLeft(item: HomebrewItem, used: StateValue | undefined): number {
  const spent = typeof used === 'object' && used !== null && !Array.isArray(used) ? ((used as Record<string, number>)[itemKey(item.name)] ?? 0) : 0;
  return Math.max(0, item.quantity - spent);
}

/**
 * The effects of using an item, ready to go on: each with its own id and the item's
 * name as its source; those counted in rounds learn their last round when there is a
 * fight to count in.
 */
export function itemEffects(item: HomebrewItem, round: number | null, makeId: () => string): HolotableEffect[] {
  return effectsFrom(item.name, item.effects, round, makeId);
}

/**
 * Effects ready to go on, from any source: an item, a feature (F-069). Those "until the
 * next turn" need to know whose turn and in which round: `nextTurn`, when there is a fight.
 */
export function effectsFrom(
  source: string,
  specs: Omit<HolotableEffect, 'id' | 'source' | 'endsAtRound' | 'endsOnTurnOf'>[],
  round: number | null,
  makeId: () => string,
  nextTurn?: { round: number; of: string },
): HolotableEffect[] {
  return specs.map((e) => ({
    ...e,
    id: makeId(),
    source,
    ...(e.until === 'rounds' && round !== null ? { endsAtRound: round + (e.rounds ?? 1) } : {}),
    ...(e.until === 'next-turn' && nextTurn !== undefined ? { endsAtRound: nextTurn.round, endsOnTurnOf: nextTurn.of } : {}),
  }));
}

/**
 * A feature of a class or archetype that gives an effect (F-069), with its numbers
 * worked out for this sheet and the book's sentence quoted. The GM decides when it
 * applies and to whom: the app does not know who stands within 10 feet.
 */
export interface FeatureEffectSummary {
  feature: string;
  from: string;
  sentence: string;
  allies: boolean;
  effects: Omit<HolotableEffect, 'id' | 'source' | 'endsAtRound' | 'endsOnTurnOf'>[];
}

/** GM → server: put a feature's effects on its owner and on the allies the GM picked. */
export interface UseFeature {
  type: 'use-feature';
  character: string;
  feature: string;
  allies: string[];
}

export function parseUseFeature(data: unknown): UseFeature | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'use-feature') return 'не здібність';
  if (typeof o['character'] !== 'string' || o['character'] === '') return 'не вказано персонажа';
  if (typeof o['feature'] !== 'string' || o['feature'] === '') return 'не вказано здібності';
  const allies = o['allies'] ?? [];
  if (!Array.isArray(allies) || allies.length > 12 || !allies.every((a) => typeof a === 'string' && a !== '')) return 'союзники — список персонажів';
  return { type: 'use-feature', character: o['character'], feature: o['feature'], allies: [...new Set(allies as string[])] };
}

/** The source an effect of a feature carries: the feature and whose it is. */
export const featureSource = (feature: string, owner: string): string => `${feature} (${owner})`;

/** Player or GM → server: use a homebrew item (F-067). `spend: false` — the GM puts its effects on without using one up. */
export interface UseItem {
  type: 'use-item';
  character: string;
  item: string;
  spend?: boolean;
}

export function parseUseItem(data: unknown): UseItem | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'use-item') return 'не використання предмета';
  if (typeof o['character'] !== 'string' || o['character'] === '') return 'не вказано персонажа';
  if (typeof o['item'] !== 'string' || o['item'].trim() === '' || o['item'].length > 120) return 'не вказано предмета';
  if (o['spend'] !== undefined && typeof o['spend'] !== 'boolean') return '«витратити» — так або ні';
  return { type: 'use-item', character: o['character'], item: o['item'], ...(o['spend'] === undefined ? {} : { spend: o['spend'] }) };
}

/**
 * Player or GM → server: throw a thing away (F-160). Counted as gone, like a used-up one,
 * but nothing is put on. A player throws away only his own; giving is the GM's alone.
 */
export interface DropItem {
  type: 'drop-item';
  character: string;
  item: string;
  count: number;
}

export function parseDropItem(data: unknown): DropItem | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'drop-item') return 'не викидання речі';
  if (typeof o['character'] !== 'string' || o['character'] === '') return 'не вказано персонажа';
  if (typeof o['item'] !== 'string' || o['item'].trim() === '' || o['item'].length > 120) return 'не вказано речі';
  const count = o['count'] ?? 1;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 10_000) return 'скільки викинути — ціле число від 1';
  return { type: 'drop-item', character: o['character'], item: o['item'], count };
}

/** Used-up items: a map from the item's key to how many, each a whole number from zero. */
export function checkItemsUsed(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'витрачені предмети — мапа «предмет → скільки»';
  for (const [name, used] of Object.entries(value as Record<string, unknown>)) {
    if (name === '' || name.length > 120) return 'назва предмета — від 1 до 120 знаків';
    if (typeof used !== 'number' || !Number.isInteger(used) || used < 0) return `витрачено «${name}» — ціле невідʼємне число`;
  }
  return null;
}

/**
 * One thing a character can do on a turn (F-107): a weapon, a power, a maneuver — in the
 * group of the action it takes, as the book says. Computed on load, never stored.
 */
export interface TurnAction {
  kind: 'weapon' | 'power' | 'maneuver';
  name: string;
  group: 'action' | 'bonus' | 'reaction' | 'other';
  /** What it costs and what to throw, in words, with the save DC when there is one. */
  detail: string;
  /** Why this weapon is not used as it should be, by the book. Absent — nothing wrong. */
  problem?: string;
  /** For a weapon: its place among the sheet's attacks. */
  attack?: number;
  /**
   * What one press of this costs (F-182), when the books give a price: the pool and the
   * number. The app knew the price all along and printed it in `detail` as words — but
   * spending was still "+1" four times and a correction from the GM.
   */
  cost?: { pool: 'force' | 'tech' | 'superiority'; points: number };
}

/** Which state field a pool is counted in, and what it is called out loud (F-182). */
export const POOL_FIELD: Record<'force' | 'tech' | 'superiority', StateField> = {
  force: 'forcePointsUsed',
  tech: 'techPointsUsed',
  superiority: 'superiorityDiceUsed',
};

/** The count and the pool it comes from, with the Ukrainian plural in agreement. */
export function poolWords(pool: 'force' | 'tech' | 'superiority', n: number): string {
  if (pool === 'superiority') return `${String(n)} ${plural(n, 'кубик', 'кубики', 'кубиків')} суперіориті`;
  const points = `${String(n)} ${plural(n, 'поінт', 'поінти', 'поінтів')}`;
  return `${points} ${pool === 'force' ? 'Сили' : 'техніки'}`;
}

/**
 * How much of a pool is left to spend (F-182): what the sheet gives, minus what the
 * table has already used. Nothing here is stored — both halves are known already.
 */
export function poolLeft(sheet: SheetSummary, pool: 'force' | 'tech' | 'superiority', state: CharacterState): number {
  const used = state[POOL_FIELD[pool]];
  const spent = typeof used === 'number' ? used : 0;
  const max = pool === 'force' ? sheet.forcePoints?.max ?? 0
    : pool === 'tech' ? sheet.techPoints?.max ?? 0
      : sheet.superiority?.quantity ?? 0;
  return Math.max(0, max - spent);
}

/**
 * What pressing a thing on the turn list does to the sheet (F-182): the change to send,
 * or the words to show instead. One press, one line in the log, one undo.
 */
export function spendFor(
  action: TurnAction,
  sheet: SheetSummary,
  state: CharacterState,
  /** Who it is used on, by their name — the caller knows the roster, this file does not. */
  targetName?: string,
): { changes: CharacterState; base: CharacterState; note: string } | string {
  const cost = action.cost;
  if (cost === undefined) return 'застосунок не знає ціни цієї дії — познач її сам';
  const field = POOL_FIELD[cost.pool];
  const used = state[field];
  const spent = typeof used === 'number' ? used : 0;
  if (cost.points > 0 && poolLeft(sheet, cost.pool, state) < cost.points) {
    return `не вистачає: треба ${poolWords(cost.pool, cost.points)}, лишилось ${String(poolLeft(sheet, cost.pool, state))}`;
  }
  const who = targetName === undefined || targetName.trim() === '' ? '' : ` на ${targetName.trim()}`;
  const price = cost.points === 0 ? 'без витрат' : `−${poolWords(cost.pool, cost.points)}`;
  return {
    changes: { [field]: spent + cost.points },
    base: { [field]: spent },
    note: `застосував «${action.name}»${who} · ${price}`,
  };
}

/** One line of a character's things (F-104): what the sheet has, what the GM added, what is left. */
// ─────────────────────────────────────────────────────────────────────────────
// Ammunition (F-181). The books give a blaster a magazine — "reload 16" — and the app
// never had the idea at all: not a field, not a counter, nothing to press. The owner's
// note after the first real game says the ammunition count never changed, and it is
// true, because there was nothing to change.
//
// The app counts, the person presses (ADR 0007): a shot is one press, a reload is one
// press, and neither happens by guessing what a roll meant.
// ─────────────────────────────────────────────────────────────────────────────

/** A "thing → how many" map out of a state field, or an empty one. */
function counts(value: StateValue | undefined): Record<string, number> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, number>) : {};
}

/** "reload 16" → 16. A weapon the books give no magazine → null. */
export function magazineOf(properties: string[]): number | null {
  for (const property of properties) {
    const found = /^\s*reload\s+(\d+)/i.exec(property);
    if (found !== null) return Number(found[1]);
  }
  return null;
}

/** "power cell (range 50/200)" → "power cell": what the weapon is loaded with. */
export function ammoTypeOf(properties: string[]): string | null {
  for (const property of properties) {
    const found = /^\s*(.+?)\s*\(range\s/i.exec(property);
    if (found !== null && found[1] !== undefined && found[1].trim() !== '') return found[1].trim().toLowerCase();
  }
  return null;
}

/**
 * Which thing in the pack a reload spends. The weapon's own words first ("power cell" →
 * "Power cell"), and failing that anything of that family left in the pack — a cryo
 * pistol is reloaded with the cryo cells the character actually carries. The name is
 * shown on the button, so a guess is a guess the player can see.
 */
export function cellFor(ammoType: string | null, inventory: InventoryRow[]): InventoryRow | null {
  if (ammoType === null) return null;
  const left = inventory.filter((row) => row.left > 0);
  const exact = left.find((row) => row.name.toLowerCase().includes(ammoType));
  if (exact !== undefined) return exact;
  const word = ammoType.split(/\s+/).at(-1) ?? ammoType;
  return left.find((row) => row.name.toLowerCase().includes(word)) ?? null;
}

/** One weapon's magazine right now (F-181). Computed from the sheet and the state. */
export interface AmmoRow {
  weapon: string;
  max: number;
  used: number;
  left: number;
  /** What a reload spends, when the pack holds anything of the kind. */
  cell: InventoryRow | null;
}

/**
 * A feature the books count the uses of (F-174): rage, Force Shield, an instinct.
 *
 * How many uses there are is the book's number, worked out by the engine from the class
 * table or from the feature's own text; what has been spent lives in the log, like every
 * other thing spent at the table.
 */
export interface LimitedFeature {
  /** The feature's name, as the book writes it. */
  name: string;
  /** Where it comes from: the class, the archetype, or the sheet itself. */
  from: string;
  /** Uses at this level. */
  total: number;
  /** Which rest gives them back, as the feature's own text says. */
  recharge: 'long-rest' | 'short-rest';
  /** The book's text, for the player to read — the reason the counter means anything. */
  text: string;
}

/** How many uses of this feature are left: the book's number less what was spent. */
export function usesLeft(feature: LimitedFeature, state: CharacterState): number {
  const spent = counts(state.holotableFeatureUses)[feature.name] ?? 0;
  return Math.max(0, feature.total - Math.max(0, spent));
}

/**
 * Spending one use of a feature in one press (F-174), the way a power is spent (F-182):
 * the change, the state it is written over, and the line the log keeps.
 *
 * Returns words instead when there is nothing left to spend — the player reads why, and
 * nothing is written. What the feature DOES is still nobody's business but the table's:
 * the app counts the use and quotes the book (ADR 0007).
 */
export function spendFeature(
  feature: LimitedFeature,
  state: CharacterState,
): { changes: CharacterState; base: CharacterState; note: string } | string {
  const left = usesLeft(feature, state);
  if (left === 0) {
    const when = feature.recharge === 'short-rest' ? 'короткого' : 'тривалого';
    return `${feature.name}: використань не лишилось — повернуться після ${when} відпочинку`;
  }
  const before = counts(state.holotableFeatureUses);
  const spent = Math.max(0, before[feature.name] ?? 0);
  return {
    changes: { holotableFeatureUses: { ...before, [feature.name]: spent + 1 } },
    base: { holotableFeatureUses: { ...before } },
    note: `${feature.name}: використання ${spent + 1} з ${feature.total}, лишилось ${left - 1}`,
  };
}

/** Which features of this sheet a rest gives the uses back to (F-174). */
export function featuresBackAfter(
  features: LimitedFeature[],
  kind: 'short' | 'long',
): string[] {
  return features.filter((f) => kind === 'long' || f.recharge === 'short-rest').map((f) => f.name);
}

/** The magazines of every weapon that has one, in the order of the sheet's attacks. */
export function ammoOf(
  attacks: { name: string; properties: string[] }[],
  used: StateValue | undefined,
  inventory: InventoryRow[] = [],
): AmmoRow[] {
  const counted = counts(used);
  const rows: AmmoRow[] = [];
  for (const attack of attacks) {
    const max = magazineOf(attack.properties);
    if (max === null) continue;
    const spent = Math.min(Math.max(counted[attack.name] ?? 0, 0), max);
    rows.push({
      weapon: attack.name,
      max,
      used: spent,
      left: max - spent,
      cell: cellFor(ammoTypeOf(attack.properties), inventory),
    });
  }
  return rows;
}

export interface InventoryRow {
  name: string;
  key: string;
  /** What can be done with it (F-176), when the sheet says. */
  kind?: ItemAbility;
  /** The slot it takes when worn (F-148, F-176). */
  slot?: string;
  /** From the sheet (or, in the demo, from the scenario). */
  base: number;
  added: number;
  used: number;
  left: number;
  equipped: boolean;
  /** The homebrew item with effects, when this thing is one (F-066). */
  homebrew?: HomebrewItem;
}

const countOf = (map: StateValue | undefined, name: string): number => {
  if (typeof map !== 'object' || map === null || Array.isArray(map)) return 0;
  const want = itemKey(name);
  let sum = 0;
  for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
    if (itemKey(k) === want && typeof v === 'number') sum += v;
  }
  return sum;
};

/**
 * A character's things (F-104): the sheet's equipment, the homebrew items it carries, and
 * what the GM added at the table, each with how many are left. Matched by name, case and
 * spaces aside; a thing appears once.
 */
/**
 * What can be done with a thing (F-176). The app used to offer "use" for everything that
 * was not equipped — a backpack, a datapad, a canteen, a deck of cards — and offered no
 * way to put armour ON at all. What a thing can do follows from what the book calls it:
 *
 * - `wear`: armour, clothing, a suit, a worn accessory — anything that goes ON and takes
 *   a slot (F-148). It is put on and taken off, never "used".
 * - `hold`: a weapon, or anything whose slot is a hand. Taken in hand and put away.
 * - `use`: a thing that is consumed by using it. For the sheet's own items that means
 *   what the books consume; the player's own items say so in the homebrew file (F-067).
 * - `none`: the backpack. Nothing to press — it is simply carried (and can be dropped,
 *   F-160).
 */
export type ItemAbility = 'wear' | 'hold' | 'use' | 'none';

export interface EquipmentRow {
  name: string;
  quantity: number;
  equipped?: boolean;
  /** What the table can do with it (F-176). */
  kind?: ItemAbility;
  /** The slot it takes when worn, when the item or the book says which (F-148). */
  slot?: string;
}

/** Whether this thing is worn right now: the sheet's own state, as changed at the table. */
export function wornNow(row: { name: string; equipped?: boolean }, state: CharacterState): boolean {
  const changed = counts(state.holotableWorn)[itemKey(row.name)];
  return changed === undefined ? row.equipped === true : changed > 0;
}

/**
 * Putting a thing on or taking it off (F-176): the change, the state it is written over,
 * and the line the log keeps. In the words of the slot it takes, because "in hands" was
 * what the sheet said about a worn uniform, and that was simply not true.
 */
export function setWorn(
  row: { name: string; equipped?: boolean; slot?: string },
  state: CharacterState,
  on: boolean,
): { changes: CharacterState; base: CharacterState; note: string } {
  const before = counts(state.holotableWorn);
  const key = itemKey(row.name);
  const where = row.slot === undefined ? '' : ` · ${slotName(row.slot)}`;
  return {
    changes: { holotableWorn: { ...before, [key]: on ? 1 : 0 } },
    base: { holotableWorn: { ...before } },
    note: `${row.name.trim()}: ${on ? 'вдягнуто' : 'знято'}${on ? where : ''}`,
  };
}

/**
 * Where a worn thing is, in the short words the table uses. `slotName` spells the slot
 * out in full for the list of slots; this is the line beside one thing, and the label
 * that said "in hands" about a worn uniform is what F-176 set out to fix.
 */
const WORN_PLACE: Record<string, string> = {
  'right-hand': 'у правій руці',
  'left-hand': 'у лівій руці',
  body: 'на тілі',
  head: 'на голові',
  'right-arm': 'на правому передпліччі',
  'left-arm': 'на лівому передпліччі',
  belt: 'на поясі',
  back: 'за спиною',
};

export function wornWhere(slot: string | undefined, kind?: ItemAbility): string {
  if (slot !== undefined && WORN_PLACE[slot] !== undefined) return WORN_PLACE[slot] as string;
  return kind === 'hold' ? 'в руках' : 'вдягнуто';
}

export function inventoryOf(
  equipment: EquipmentRow[],
  homebrew: HomebrewItem[],
  added: StateValue | undefined,
  used: StateValue | undefined,
): InventoryRow[] {
  const rows = new Map<string, InventoryRow>();
  const put = (name: string, base: number, equipped: boolean, kind?: ItemAbility, slot?: string): void => {
    const key = itemKey(name);
    const row = rows.get(key);
    if (row === undefined) {
      rows.set(key, {
        name: name.trim(), key, base, added: 0, used: 0, left: 0, equipped,
        ...(kind === undefined ? {} : { kind }),
        ...(slot === undefined ? {} : { slot }),
      });
    } else if (equipped) row.equipped = true;
  };
  for (const e of equipment) put(e.name, e.quantity, e.equipped === true, e.kind, e.slot);
  for (const h of homebrew) {
    if (!rows.has(itemKey(h.name))) put(h.name, h.quantity, false);
    const row = rows.get(itemKey(h.name));
    if (row !== undefined) row.homebrew = h;
  }
  if (typeof added === 'object' && added !== null && !Array.isArray(added)) {
    for (const name of Object.keys(added as Record<string, unknown>)) {
      if (!rows.has(itemKey(name))) put(name, 0, false);
    }
  }
  for (const row of rows.values()) {
    row.added = countOf(added, row.name);
    row.used = countOf(used, row.name);
    row.left = Math.max(0, row.base + row.added - row.used);
  }
  return [...rows.values()];
}

/** Effects that end with this: the fight, or a rest (a long rest ends the short-rest ones too). */
export function effectsAfter(list: HolotableEffect[], ending: 'fight' | 'short' | 'long'): HolotableEffect[] {
  return list.filter((e) => {
    // Rounds only run inside a fight: whatever is left of them ends with it.
    if (ending === 'fight') return e.until !== 'fight' && e.until !== 'rounds' && e.until !== 'next-turn';
    if (ending === 'short') return e.until !== 'short-rest';
    return e.until !== 'short-rest' && e.until !== 'long-rest';
  });
}

/** Character state — a subset of currentStats in the sw5e.com format (ADR 0001). */
export type CharacterState = Partial<Record<StateField, StateValue>>;

/** Who made the change. This is what gives the GM a notification feed with no extra machinery. */
export interface Author {
  kind: 'player' | 'gm' | 'system';
  id: string;
  character?: string;
}

/** One change to one field: from → to. The from/to pair makes undo free. */
export interface Change {
  field: StateField;
  from: StateValue | undefined;
  to: StateValue;
}

/** A line of the log. Never rewritten, never deleted. */
export interface GameEvent {
  id: string;
  at: number;
  author: Author;
  type: 'state.changed';
  character: string;
  changes: Change[];
  note?: string;
  /** Id of the intent that made this event, when the client gave one (F-045). */
  intent?: string;
}

/** Client → server: an intent to change state. The server decides whether it is allowed. */
export interface Intent {
  type: 'intent';
  character: string;
  changes: CharacterState;
  note?: string;
  /**
   * The values the client saw when the person pressed the button (F-045). With it the
   * server applies the DIFFERENCE onto the current state instead of overwriting it, so
   * a GM's −7 and a player's +5 at the same moment both survive.
   */
  base?: CharacterState;
  /**
   * Client-made id. The client resends an intent until it hears an ack, and the server
   * applies each id once — so a dropped wifi neither loses nor doubles a change.
   */
  id?: string;
}

/** Server → the sender: the intent with this id is dealt with, do not resend it. */
export interface Ack {
  type: 'ack';
  intent: string;
}

/** Server → everyone: an event happened. */
export interface EventHappened {
  type: 'event';
  event: GameEvent;
  state: CharacterState;
}

/**
 * Where a number comes from (F-042): the parts always add up to the total. Computed
 * on load, never stored, like every other number on the card.
 */
export interface Explanation {
  total: number;
  parts: { label: string; value: number; handEdit?: boolean }[];
  notes: string[];
}

/**
 * A character boiled down to what fits on a GM card. Every number here is computed by
 * the engine on load and never stored (ADR 0003) — it travels over the wire, not to
 * disk. What the players spend during the session lives in CharacterState instead.
 */
export interface SheetSummary {
  slug: string;
  name: string;
  /** One line under the name: "Kel Dor · Scholar 4 · Politician Pursuit". */
  line: string;
  maxHitPoints: number;
  armorClass: number;
  initiative: number;
  passivePerception: number;
  proficiencyBonus: number;
  abilityModifiers: Record<string, number>;
  savingThrows: Record<string, number>;
  /** Hit dice the character has in total, per die size — the level, split by class. */
  hitDice: { size: string; count: number }[];
  /** Pools the GM watches. Absent when the character has none. */
  forcePoints?: { max: number; dcLight: number; dcDark: number };
  techPoints?: { max: number; dc: number };
  superiority?: { quantity: number; size: string };
  /**
   * Attacks, so the GM can call for a roll without opening the sheet. `kind` says
   * whether the weapon shoots or strikes, so an effect can hit just one sort (F-083).
   */
  attacks: { name: string; kind: 'ranged' | 'melee'; toHit: number; damage: string; damageDice: string; damageType: string; properties: string[] }[];
  /** What the A4 sheet needs on top of the card (F-030). Computed, never stored. */
  details: SheetDetails;
  /** The parts of `line`, kept apart so each can be translated (F-025). */
  species: string | null;
  classes: { name: string; levels: number; archetype?: string }[];
  /** Maneuvers the character knows, with the DC each one actually uses. */
  maneuvers: { name: string; cost: number; saveDC: number | null }[];
  /** How many powers are on the sheet — a count, not a list. */
  powers: number;
  /** All eighteen skills with their final modifier, in the order of the rules. */
  skills: { name: string; modifier: number; proficiency: 'none' | 'Proficient' | 'Expertise' }[];
  /**
   * The breakdown behind each number on the card (F-042). Keys: hitPoints, armorClass,
   * initiative, passivePerception, ability:<Ability>, save:<Ability>, skill:<Skill>,
   * attack:<index in attacks>.
   */
  explain: Record<string, Explanation>;
  /**
   * Advantage or disadvantage from active effects, per breakdown key (F-065). An
   * attack's key is `attack:<index in attacks>`, because an effect may hit one weapon
   * and not the next one (F-083).
   */
  rollModes?: Record<string, 'advantage' | 'disadvantage' | 'both'>;
  /** What puts each of those marks there, in words — an effect or the armour (F-200). */
  rollModeWhy?: Record<string, string[]>;
  /** Features that give an effect the GM can put on (F-069). Absent when there are none. */
  featureEffects?: FeatureEffectSummary[];
  /**
   * Features the books count the uses of (F-174), with the book's text. Absent when the
   * character has none the engine can count.
   */
  limitedFeatures?: LimitedFeature[];
  /** Features that change how a rest goes, with the sheet's own text (F-113). */
  restTraits?: { name: string; text: string }[];
  /**
   * The sheet's equipment, book items and the player's own, as sw5e.com wrote it (F-104),
   * with what each thing can actually DO (F-176) and the slot it takes when it is worn.
   */
  equipment: EquipmentRow[];
  /** Credits as sw5e.com wrote them (F-159); what the GM gave and took is in the state. */
  credits: number;
  /** What is worn and held, slot by slot (F-148). Computed, never stored (ADR 0003). */
  slots: SlotRow[];
  /** What the character can do on a turn, by the kind of action it takes (F-107). */
  turnActions: TurnAction[];
  /**
   * Every hand edit in the sheet, with a verdict (F-043): unknown origin, redundant,
   * a choice the sheet never recorded, or the stats of a custom item. `key` is the
   * same as in `explain`, so the card can mark the number it changes.
   */
  handEdits: { key: string; text: string; verdict: 'unknown' | 'redundant' | 'choice' | 'customItem' }[];
  /**
   * What the engine could not work out on its own, verbatim. The GM card shows a
   * marker, because a number nobody can explain is the thing that costs a session.
   */
  warnings: string[];
  /** Choices the sheet never recorded (F-134): an unspent level, an increase "of your choice". */
  choices?: ChoiceGap[];
  /** What one more level of each class gives, by the book (F-134). */
  nextLevels?: LevelGain[];
  /** Parts put into weapons (F-088); absent — nothing is put in, and nothing more shows. */
  weaponParts?: { weapon: string; parts: WeaponPart[] }[];
}

/** One part in a weapon (F-088): what it gives, and whether the app counts it. */
export interface WeaponPart {
  name: string;
  /** What the engine counts, in Ukrainian words: a bonus to hitting, to a skill. */
  counted: string[];
  /** What the table applies by hand: the owner's note, or the book's first sentence. */
  byHand?: string;
  /** A part made for another kind of weapon — marked, not refused. */
  mismatch?: string;
  /** Neither in the book nor among the homebrew items. */
  unknown?: true;
  from: 'book' | 'homebrew';
}

/** A choice the sheet never recorded (F-134), in the words the GM reads. */
export interface ChoiceGap {
  kind: 'unspent-level' | 'ability-choice' | 'improvement' | 'hit-points' | 'archetype';
  text: string;
  /** What exactly has to be chosen. */
  choose: string;
  options?: string[];
  /** Present when the choice can be written into the sheet (F-135, F-138). */
  write?: { kind: 'species-ability' | 'feat-ability'; abilities: string[]; feat?: string };
}

/** What one more level of a class gives, by the book (F-134). */
export interface LevelGain {
  className: string;
  level: number;
  totalLevel: number;
  proficiencyBonus: { from: number; to: number };
  /** `again` — a feature already had, getting stronger at this level. */
  features: { name: string; from: string; again?: boolean }[];
  improvement: boolean;
  archetype: boolean;
  changes: { label: string; from: string; to: string }[];
  hitDie: { faces: number; average: number } | null;
}

/**
 * Server → GM on connect: the latest events of the current session, oldest first
 * (F-047). The feed is rebuilt from the log, so reloading the GM page loses nothing.
 */
export interface History {
  type: 'history';
  events: GameEvent[];
  /** Fights of this session that have ended, for the feed (F-059). */
  fights?: FightSummary[];
}

/** How many past events the GM gets on connect — the feed shows the latest few anyway. */
export const HISTORY_LIMIT = 100;

/** The rest of a character, for the printed sheet (F-030). */
export interface SheetDetails {
  level: number;
  background: string | null;
  alignment: string | null;
  speed: { walk: number | null; other: { kind: string; feet: number }[] };
  abilityScores: Record<string, number>;
  /** Abilities whose saving throw the character is proficient in. */
  proficientSaves: string[];
  casting: {
    kind: 'force' | 'tech';
    source: string;
    points: number;
    saveDC: string;
    attack: string;
    maxPowerLevel: string;
    powers: string[];
    /** Added by hand beyond the book (F-016). */
    customPowers: string[];
  }[];
  feats: string[];
  /**
   * What the sheet itself carries as a written feature — fighting styles, instincts,
   * ideals — with the text sw5e.com holds for it. Names alone used to come through here,
   * and the text only ever reached paper (F-174).
   */
  customFeatures: { name: string; text: string }[];
  languages: string[];
}

/** HTTP: everything the print page needs, in one read — GET /sheets.json (F-030). */
export interface PrintData {
  session: number;
  sheets: Record<string, SheetSummary>;
  characters: Record<string, CharacterState>;
  glossary: Record<string, string>;
  /** The ships and their state, for the ship sheet (F-031). */
  ships?: Record<string, { summary: ShipSummary; state: ShipState }>;
  /** Who is at which station, and what they took there (F-031). */
  deployments?: Record<string, DeploymentSummary[]>;
  /** What is wrong with the owner's ship or deployment files, in words (F-031). */
  shipProblems?: string[];
  /** The six station cards, in the book's order (F-032). */
  roles?: RoleCard[];
  /** The actions of starship combat, as the book states them (F-032). */
  shipActions?: ShipActionCard[];
  /** The full text behind the names on the sheet, per character (F-129). */
  descriptions?: Record<string, SheetDescriptions>;
  /** Companions, with everything their own sheet needs (F-130). */
  companions?: Record<string, CompanionPrint>;
  /** The companions' state at the moment of printing, apart from the party's (F-130). */
  companionStates?: Record<string, CharacterState>;
  /** Who the character is, for the pages the sample has and the card does not (F-144). */
  profiles?: Record<string, CharacterProfile>;
}

/**
 * Server → screen on connect: who the character is (F-177). The same profile paper gets
 * (F-144), which until now reached paper only — so the phone had no biography to show
 * even if a tab for it existed. A player is sent their own; the GM is sent the party's.
 */
export interface ProfilesMessage {
  type: 'profiles';
  profiles: Record<string, CharacterProfile>;
}

/**
 * The part of a character that no number can hold (F-144): what they look like, what
 * drives them, where they came from, what they own and what they are trained in. The
 * player wrote all of it on sw5e.com, mostly in Ukrainian; the sheet prints it as it
 * stands and translates nothing.
 */
export interface CharacterProfile {
  /** Appearance and papers: gender, age, height, weight, hair, eyes, skin, birthplace. */
  looks: { label: string; value: string }[];
  /** How they look, in the player's own words. */
  appearance: string;
  /** Personality trait, ideal, bond, flaw — the four of the book, as written. */
  traits: { label: string; value: string }[];
  backstory: string;
  credits: number;
  /** Weapons, armour and tools the character is trained with, beyond the class list. */
  proficiencies: { label: string; names: string[] }[];
  languages: string[];
  /** Notes the player keeps on the sheet itself. */
  notes: string;
}

/**
 * A companion as its printed sheet needs it (F-130). The card at the table needs three
 * numbers and sends `CompanionSummary`; paper needs the whole creature, so the server
 * puts the engine's sheet here — computed, never stored (ADR 0003).
 */
export interface CompanionPrint {
  slug: string;
  name: string;
  /** The owner's name as printed, not the slug. */
  ownerName: string;
  /** What kind of companion it is, in the book's words: "Tracker droid". */
  label: string;
  level: number;
  proficiencyBonus: number;
  size: string;
  creatureType: string;
  speed: number;
  abilityScores: Record<string, number>;
  abilityModifiers: Record<string, number>;
  armorClass: number;
  initiative: number;
  maxHitPoints: number;
  hitDice: string;
  passivePerception: number;
  skills: { name: string; ability: string; proficient: boolean; modifier: number }[];
  attacks: { name: string; toHit: number; damage: string; damageType: string }[];
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
  traits: string[];
  languages: string[];
  feats: string[];
  tool: string | null;
  companionClass: string | null;
  /** What the engine could not work out. Shown on the GM's screen, not on paper (F-142). */
  warnings: string[];
  /**
   * Numbers the owner's own sheet sets against the book (`levelOverride`,
   * `hitPointsMaximumOverride`). Paper marks them ✎, as it marks a hand edit on a character.
   */
  fromSheet: { level: boolean; maxHitPoints: boolean };
  /** The two sentences of the book on fighting with a companion. */
  rules: string[];
}

/**
 * What a printed sheet needs to replace the phone (F-129): every power, maneuver,
 * feature and trait the character has, with the book's own words. Built from the
 * archive when asked for; nothing of it is stored (ADR 0003).
 */
export interface SheetDescriptions {
  powers: PrintEntry[];
  maneuvers: PrintEntry[];
  features: PrintEntry[];
}

/** One named thing with the facts above its text, as the reference shows it. */
export interface PrintEntry {
  /** The name in the book's English; the sheet translates it with the glossary. */
  name: string;
  /** Which part of the glossary holds its Ukrainian name, when one does. */
  kind?: TermKind;
  /** Where it comes from: a class, an archetype, the species, a feat, the background. */
  from: string;
  /** Short facts for the line under the name: level, casting time, range, duration. */
  facts: string[];
  /** The book's text, as plain text. Empty when the archive has no description. */
  text: string;
  /** One or two sentences in Ukrainian, from the owner's own file (F-143). */
  summary?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Role cards (F-032). One card per station on the ship: what the book says the station
// is, what its abilities are at the rank this character has, and the text of the
// gambits and ventures they chose. Every word comes from the archive at the moment the
// card is asked for — nothing on a card is stored (ADR 0003).
// ─────────────────────────────────────────────────────────────────────────────

/** The six stations of a ship, in the book's order. */
export const DEPLOYMENTS = [
  'Pilot', 'Gunner', 'Mechanic', 'Operator', 'Technician', 'Coordinator',
] as const;

/** One named piece of book text on a card. */
export interface RoleCardText {
  name: string;
  text: string;
  /** Where the power die must sit, for abilities that burn one. */
  powerDie?: string;
  /** What the book demands before a venture can be chosen. */
  prerequisite?: string;
  /** The owner's short Ukrainian line for paper (F-146), from summaries.json. */
  summary?: string;
}

export interface RoleCard {
  /** The station, as the book names it: Pilot, Gunner, … */
  deployment: string;
  /** The book's one sentence about what this station does. */
  role: string;
  /** What this station calls its powered abilities: Tactics, Gambits, … */
  word: string;
  /** The station's abilities at this character's rank. */
  rankFeatures: RoleCardText[];
  /** Who mans the station, by slug; null when nobody does. */
  character: string | null;
  /** Their name as the table says it, when someone mans the station. */
  name?: string;
  rank: number | null;
  specialty: boolean;
  techniques: RoleCardText[];
  ventures: RoleCardText[];
  /** Names the book does not know, and anything else wrong with this card. */
  problems: string[];
}

/**
 * Server → one screen: the card of the station this screen's player mans (F-061). The
 * GM's screens get nothing here — the GM prints all six from the ship's page (F-032).
 * A player with no station gets `card: null`, and the phone says so plainly.
 */
export interface RoleCardMessage {
  type: 'role-card';
  ship: string | null;
  card: RoleCard | null;
  actions: ShipActionCard[];
}

export interface ShipActionCard {
  name: string;
  text: string;
  /**
   * The checks the book states for the action, e.g. "DC 10 Strength (Boost)". Empty
   * where the book states none: there the GM decides what roll the action needs, and
   * the card says so rather than showing a number nobody wrote.
   */
  checks: string[];
  /** Helm is the pilot's alone; the rest are anyone's, as logic dictates. */
  pilotOnly: boolean;
  /** The owner's short Ukrainian line for paper (F-146), from summaries.json. */
  summary?: string;
  parts: { name: string; checks: string[] }[];
}


/** Server → client: the computed sheets. Sent once, on connect. */
export interface Sheets {
  type: 'sheets';
  sheets: Record<string, SheetSummary>;
}

/** Server → client: the full state of every character, on connect. */
export interface FullState {
  type: 'state';
  characters: Record<string, CharacterState>;
  /** Companions' state, apart from the party (F-039). */
  companions?: Record<string, CharacterState>;
}

/** Server → client: the intent was refused, and why. */
export interface Refusal {
  type: 'refused';
  reason: string;
}

/** Commit message for a closed session. Ukrainian: the owner reads git history. */
export function sessionCommitMessage(closed: number, events: number): string {
  const nn = String(closed).padStart(2, '0');
  return `Сесія ${nn} закрита: ${events} ${plural(events, 'зміна', 'зміни', 'змін')}`;
}

/** Ukrainian plural form: one for 1 and 21, few for 2-4 and 22, many for 5-20 and 11-14. */
export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  if (units >= 2 && units <= 4) return few;
  return many;
}

// ─────────────────────────────────────────────────────────────────────────────
// Glossary (F-025). Game terms are shown in Ukrainian next to the English the books
// use, from a plain file the owner edits: state/i18n/uk/terms.json.
// ─────────────────────────────────────────────────────────────────────────────

export type TermKind =
  | 'ability' | 'skill' | 'condition' | 'damage' | 'property'
  | 'species' | 'class' | 'archetype' | 'weapon' | 'maneuver'
  | 'power' | 'feat' | 'background'
  // Glossary level 2 (F-052): items that are not weapons, and the bestiary.
  | 'item' | 'monster'
  // Ships (F-091): stations, sizes, ship weapons, the stations' techniques and ventures,
  // and the actions of a space fight.
  | 'deployment' | 'starship-size' | 'starship-weapon' | 'technique' | 'venture' | 'ship-action'
  // What a character has from a class, an archetype, the species or the background, and
  // the fighting styles, masteries and lightsaber forms (F-154).
  | 'feature'
  // The rest of a printed sheet (F-155): languages, alignment, weapon and armour proficiencies.
  | 'language' | 'alignment' | 'proficiency'
  // A ship's own words (F-156): its systems, the skills its checks name, its role.
  | 'ship-system' | 'ship-skill' | 'ship-role';

/** Glossary key of a term: "skill.sleight-of-hand", "maneuver.parry-improved". */
export function termKey(kind: TermKind, english: string): string {
  return `${kind}.${english.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

/**
 * A check as the book states it ("DC 10 Strength (Boost)") in the words of the table
 * (F-156): the ability and the ship's skill by their glossary words, and the two long
 * tails the book adds to Patch and Regenerate Shields said in Ukrainian. `word` gives one
 * word, without the English beside it; a word it cannot give stays English.
 */
export function checkText(check: string, word: (kind: TermKind, english: string) => string): string {
  let translated = false;
  const out = check.replace(
    /\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) \(([A-Z][A-Za-z]+)\)/g,
    (whole, ability: string, skill: string) => {
      const said = `${word('ability', ability)} (${word('ship-skill', skill)})`;
      if (said !== whole) translated = true;
      return said;
    },
  );
  if (!translated) return out;
  return out
    .replace(/, DC = 10 or half the ship's missing hull points, whichever number is higher/, ', DC — 10 або половина втрачених очок корпусу, що більше')
    .replace(/, DC = 10 or half the ship's missing shield points, whichever number is higher/, ', DC — 10 або половина втрачених очок щитів, що більше');
}

/** How terms are shown: both languages, Ukrainian only, or English only. */
export type TermMode = 'both' | 'uk' | 'en';

/**
 * A term as the screen shows it. Without a translation it stays English in every mode:
 * an untranslated word is better than an empty one, and it tells the owner what is
 * missing from the glossary.
 */
export function showTerm(glossary: Record<string, string>, mode: TermMode, kind: TermKind, english: string): string {
  const name = english.trim();
  const uk = glossary[termKey(kind, name)];
  if (uk === undefined || uk === '' || mode === 'en') return name;
  if (mode === 'uk') return uk;
  return uk.toLowerCase() === name.toLowerCase() ? uk : `${uk} (${name})`;
}

/** One row of the glossary editor: a term the app knows, with its English name. */
export interface GlossaryRow {
  key: string;
  kind: TermKind;
  english: string;
  /** Shown on the five sheets — these matter first. */
  onSheets: boolean;
}

/** Server → GM on connect: every term worth translating, for the editor (F-033). */
export interface GlossaryIndex {
  type: 'glossary-index';
  rows: GlossaryRow[];
}

/** Server → GM: compendium terms matching a glossary search, translated or not (F-052). */
export interface GlossaryFound {
  type: 'glossary-found';
  q: string;
  rows: GlossaryRow[];
}

/** Longest word the glossary accepts — a term, not a paragraph. */
export const TERM_MAX_LENGTH = 120;

/** Checks a glossary edit. Returns the edit, trimmed, or why it is refused. */
export function parseGlossarySet(data: unknown): GlossarySet | string {
  if (typeof data !== 'object' || data === null) return 'правка глосарію не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'glossary-set') return 'не правка глосарію';
  const key = o['key'];
  if (typeof key !== 'string' || !/^[a-z]+(-[a-z]+)*\.[a-z0-9-]+$/.test(key)) return 'ключ терміна має вигляд «вид.назва», латиницею';
  const value = o['value'];
  if (typeof value !== 'string') return 'слово мусить бути текстом';
  const trimmed = value.trim();
  if (trimmed.length > TERM_MAX_LENGTH) return `задовго: термін — до ${TERM_MAX_LENGTH} знаків`;
  return { type: 'glossary-set', key, value: trimmed };
}

/** Server → client: the glossary, sent once on connect. */
export interface GlossaryMessage {
  type: 'glossary';
  terms: Record<string, string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Reference (F-049): search the rules and read a document, over plain HTTP.
// ─────────────────────────────────────────────────────────────────────────────

/** One search result: a compendium document, or a section of a rule (anchor). */
export interface RefHit {
  type: string;
  key: string;
  name: string;
  /** The Ukrainian name from the glossary, when there is one. */
  uk?: string;
  /** For a part of a long rule — a condition in the conditions chapter — the heading to open at. */
  anchor?: string;
  /** What kind of thing it is, in Ukrainian words for the reader: a power, an item, a rule. */
  typeLabel: string;
  /**
   * For a creature (F-171): how hard it is, in one line — CR, size, kind, AC and HP.
   * Without it the GM picked a name out of a list and only then saw what he had taken.
   */
  line?: string;
  /**
   * Where the row came from (F-188). The book is the default and says nothing; a row of
   * his own SAYS so, in the row itself, so the GM never mistakes what he wrote for what
   * the book says. A row from the story also carries `own` — the numbers he wrote.
   */
  from?: 'сюжет' | 'хомбрю';
  /** F-188: his own statblock, for a row that came out of the story block. */
  own?: StoryStatblock;
  /** F-188: which file of his it stands in, so two sessions do not look alike. */
  file?: string;
}

/** A document as the reference page shows it: short facts, then the book's text. */
export interface RefDoc {
  type: string;
  key: string;
  name: string;
  uk?: string;
  typeLabel: string;
  /** `links`, when present, split the value into parts that open their own page (F-050). */
  facts: { label: string; value: string; links?: { text: string; kind?: TermKind; english?: string }[] }[];
  /** Markdown, as the books write it. `title` is a sub-heading, e.g. a species trait. */
  sections: { title?: string; text: string }[];
}

/** Heading anchor inside a rule: "Prone" → "prone", "Exhaustion Level" → "exhaustion-level". */
export function anchorOf(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Server → client on connect: a few lines from the book for each term the screens show,
 * keyed like the glossary (F-051). Shown on hover, without leaving the page.
 */
export interface Briefs {
  type: 'briefs';
  briefs: Record<string, string>;
  /**
   * What each exhaustion level does, from the book's table — index 0 is level 1
   * (F-056). The effects add up: level 2 is level 1's effect and its own.
   */
  exhaustion?: string[];
  /**
   * The book's conditions, by their English names (F-175). The glossary index goes to
   * the GM alone and is large; the phone needs this one short list to offer the same
   * choice the GM has, so it rides along with the briefs, which every screen gets.
   */
  conditions?: string[];
}

/** The effects of an exhaustion level, all of them, as the book says they add up (F-056). */
export function exhaustionEffects(table: string[], level: number): string[] {
  return table.slice(0, Math.max(0, Math.min(level, table.length)));
}

/** Most conditions one participant may carry, and the longest name — a condition, not a note. */
export const MAX_CONDITIONS = 12;
export const CONDITION_MAX_LENGTH = 40;

/** Checks a list of conditions. Returns why it is no good, or null. */
export function checkConditions(list: unknown): string | null {
  if (!Array.isArray(list) || list.some((c) => typeof c !== 'string')) return 'умови мусять бути списком рядків';
  if (list.length > MAX_CONDITIONS) return `умов не більше ${MAX_CONDITIONS}`;
  if (list.some((c) => (c as string).trim() === '' || (c as string).length > CONDITION_MAX_LENGTH)) {
    return `умова — від 1 до ${CONDITION_MAX_LENGTH} знаків`;
  }
  if (new Set(list as string[]).size !== list.length) return 'одна умова двічі';
  return null;
}

/** Address of the reference page a term opens (F-050). The reference finds the document. */
export function termUrl(kind: TermKind, english: string): string {
  return `/?as=ref&term=${kind}&name=${encodeURIComponent(english.trim())}`;
}

/** A link straight into the reference at one section of a rules chapter (F-085). */
export function ruleUrl(key: string, anchor?: string): string {
  return docUrl('rule', key, anchor);
}

/**
 * The same address for any kind of document in the archive, not only the `rule` ones:
 * starship rules, species, equipment. The reference page takes the type from the
 * address, so a card can link straight to the page it quotes (F-032).
 */
export function docUrl(type: string, key: string, anchor?: string): string {
  return `/?as=ref&doc=${type}/${key}${anchor === undefined ? '' : `#${anchor}`}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Death saving throws (F-058). At 0 hit points a character is down and rolls a d20 each
// turn. The field is sw5e.com's own `currentStats.deathSaves` (ADR 0001); being down is
// worked out from hit points every time and never stored (ADR 0003).
// ─────────────────────────────────────────────────────────────────────────────

export interface DeathSaves {
  successes: number;
  failures: number;
}

/** How many of each it takes: three successes to stabilise, three failures to die. */
export const DEATH_SAVES_LIMIT = 3;

/** The marks as they stand; anything missing or odd reads as none. */
export function deathSavesOf(state: CharacterState): DeathSaves {
  const v = state.deathSaves as Partial<DeathSaves> | undefined;
  const n = (x: unknown): number => (typeof x === 'number' && Number.isInteger(x) ? Math.min(DEATH_SAVES_LIMIT, Math.max(0, x)) : 0);
  return { successes: n(v?.successes), failures: n(v?.failures) };
}

export function checkDeathSaves(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'рятівні від смерті — обʼєкт';
  const o = value as Record<string, unknown>;
  for (const key of Object.keys(o)) if (key !== 'successes' && key !== 'failures') return `«${key}» — не рятівний`;
  for (const key of ['successes', 'failures']) {
    const v = o[key];
    if (v !== undefined && (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > DEATH_SAVES_LIMIT)) {
      return `рятівних — від 0 до ${DEATH_SAVES_LIMIT}`;
    }
  }
  return null;
}

/** Player (or GM) → server: a death saving throw, rolled at the table (F-058). */
export interface DeathSave {
  type: 'death-save';
  character: string;
  roll: number;
  /** The sum the person worked out, when they count (ADR 0007) — a feat can add to it. */
  said?: number;
}

export function parseDeathSave(data: unknown): DeathSave | string {
  if (typeof data !== 'object' || data === null) return 'рятівний не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'death-save') return 'не рятівний від смерті';
  const character = o['character'];
  if (typeof character !== 'string' || character === '') return 'не вказано персонажа';
  const problem = checkInitiativeRoll(o['roll']);
  if (problem !== null) return problem;
  const save: DeathSave = { type: 'death-save', character, roll: o['roll'] as number };
  if (o['said'] !== undefined) {
    const trouble = checkDeclaredTotal(o['said']);
    if (trouble !== null) return trouble;
    save.said = o['said'] as number;
  }
  return save;
}

/**
 * What a death save does, by the book: 10 or more is a success, a natural 1 two
 * failures, a natural 20 brings the character back with 1 hit point. A death save is a
 * bare d20 — no ability, no proficiency — so only the die counts (F-095). A total the
 * person may still send is ignored.
 */
export function deathSaveOutcome(roll: number): 'success' | 'failure' | 'double-failure' | 'revive' {
  if (roll === 20) return 'revive';
  if (roll === 1) return 'double-failure';
  return roll >= 10 ? 'success' : 'failure';
}

// ─────────────────────────────────────────────────────────────────────────────
// Companions (F-039): a creature of its own — its own hit points, its own initiative —
// that fights alongside its owner and belongs to the owner's player.
// ─────────────────────────────────────────────────────────────────────────────

/** A companion boiled down to what the table needs. Computed on load, never stored. */
export interface CompanionSummary {
  /** State slug of the companion — the file name: "nigra-4-droid". */
  slug: string;
  name: string;
  /** Slug of the owner's character. */
  owner: string;
  /** The companion's level (F-139), and whether the next one has choices to fill. */
  level?: number;
  canLevel?: boolean;
  maxHitPoints: number;
  armorClass: number;
  initiative: number;
  attacks: { name: string; toHit: number; damage: string }[];
  warnings: string[];
}

/** Server → everyone on connect: the companions, and the book's rules for fighting with one. */
export interface CompanionsMessage {
  type: 'companions';
  companions: Record<string, CompanionSummary>;
  /** Sentences from the book, verbatim: acting together, and what a companion may do alone. */
  rules: string[];
}

/** Default port. Changed through HOLOTABLE_PORT. */
export const DEFAULT_PORT = 7777;

/** Parses a greeting from arbitrary JSON. Returns null when it is not a greeting. */
export function parseHello(data: unknown): Hello | null {
  if (typeof data !== 'object' || data === null) return null;
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'hello') return null;
  const role = o['role'];
  if (role !== 'gm' && role !== 'player') return null;
  const character = o['character'];
  if (character !== undefined && typeof character !== 'string') return null;
  return character === undefined
    ? { type: 'hello', role }
    : { type: 'hello', role, character };
}


/** Whether this is one of the state fields that can be changed. */
export function isStateField(what: string): what is StateField {
  return (STATE_FIELDS as readonly string[]).includes(what);
}

/**
 * Parses an intent. Returns a string with the reason when the intent is no good.
 * Validation lives here, in the shared package, so client and server judge alike.
 */
export function parseIntent(data: unknown): Intent | string {
  if (typeof data !== 'object' || data === null) return "намір не обʼєкт";
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'intent') return 'не намір';
  const character = o['character'];
  if (typeof character !== 'string' || character === '') return 'не вказано персонажа';
  const changes = o['changes'];
  if (typeof changes !== 'object' || changes === null) return 'немає змін';

  const checked = checkFields(changes as Record<string, unknown>);
  if (typeof checked === 'string') return checked;
  if (Object.keys(checked).length === 0) return 'порожній намір';

  const result: Intent = { type: 'intent', character, changes: checked };
  const note = o['note'];
  if (note !== undefined && note !== '') result.note = String(note);

  const base = o['base'];
  if (base !== undefined) {
    if (typeof base !== 'object' || base === null) return 'базис наміру не обʼєкт';
    const checkedBase = checkFields(base as Record<string, unknown>);
    if (typeof checkedBase === 'string') return `базис: ${checkedBase}`;
    result.base = checkedBase;
  }

  const id = o['id'];
  if (id !== undefined) {
    if (typeof id !== 'string' || id === '' || id.length > 100) return 'негодящий id наміру';
    result.id = id;
  }
  return result;
}

/** A character's credits now (F-159): the sheet's, plus what the GM gave, minus what he took. */
export function creditsOf(sheetCredits: number, state: CharacterState): number {
  const n = (v: StateValue | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return Math.max(0, sheetCredits + n(state.holotableCreditsGiven) - n(state.holotableCreditsTaken));
}

/** Validates state fields and their values. Returns the checked fields or why not. */
function checkFields(changes: Record<string, unknown>): CharacterState | string {
  const checked: CharacterState = {};
  for (const [field, value] of Object.entries(changes)) {
    if (!isStateField(field)) return `поле «${field}» не можна міняти за столом`;
    if (field === 'holotableEffects') {
      const problem = checkEffects(value);
      if (problem !== null) return problem;
      checked[field] = value as HolotableEffect[];
    } else if (field === 'deathSaves') {
      const problem = checkDeathSaves(value);
      if (problem !== null) return problem;
      checked[field] = value as HitDiceUsed;
    } else if (field === 'holotableItemsUsed' || field === 'holotableItemsAdded' || field === 'holotableAmmoUsed' || field === 'holotableFeatureUses' || field === 'holotableWorn') {
      const problem = checkItemsUsed(value);
      if (problem !== null) return problem;
      checked[field] = value as HitDiceUsed;
    } else if (field === 'hitDiceUsed') {
      const problem = checkHitDiceUsed(value);
      if (problem !== null) return problem;
      checked[field] = value as HitDiceUsed;
    } else if (field === 'conditions') {
      const problem = checkConditions(value);
      if (problem !== null) return problem;
      checked[field] = (value as string[]).map((c) => c.trim());
    } else if (field === 'hasInspiration') {
      if (typeof value !== 'boolean') return 'натхнення мусить бути так або ні';
      checked[field] = value;
    } else if (field === 'holotableAlignment') {
      // The one number here that goes below zero: Dark is negative (F-115).
      if (typeof value !== 'number' || !Number.isInteger(value) || Math.abs(value) > ALIGNMENT_LIMIT) {
        return 'схильність — ціле число від Dark 100 до Light 100';
      }
      checked[field] = value;
    } else if (field === 'holotableCreditsGiven' || field === 'holotableCreditsTaken') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return 'кредити — ціле невідʼємне число';
      checked[field] = value;
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return `«${field}» мусить бути числом`;
      }
      if (value < 0) return `«${field}» не може бути відʼємним`;
      checked[field] = value;
    }
  }
  return checked;
}

const isMap = (v: StateValue | undefined): v is HitDiceUsed =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Moves an intent onto the current state (F-045). `wanted` is what the person asked
 * for, `base` is what they were looking at when they asked; the difference between the
 * two is the change, and that difference is applied to what is true NOW.
 *
 * - numbers: the delta, kept inside the field's own range (−5 HP stays −5 HP whatever
 *   happened since; alignment is the one field whose range goes below zero, F-166);
 * - lists: what was added is added, what was removed is removed;
 * - spent hit dice: the delta per die size;
 * - yes/no: set only if the person actually flipped it.
 *
 * A field missing from `base` is set as asked — the old, absolute behaviour.
 */
export function rebase(current: CharacterState, base: CharacterState, wanted: CharacterState): CharacterState {
  const result: CharacterState = {};
  for (const [field, to] of Object.entries(wanted) as [StateField, StateValue][]) {
    const was = base[field];
    const now = current[field];
    if (was === undefined) {
      result[field] = to;
    } else if (typeof to === 'number' && typeof was === 'number') {
      const { min, max } = rangeOf(field);
      const moved = (typeof now === 'number' ? now : 0) + (to - was);
      result[field] = max === null ? Math.max(min, moved) : Math.min(max, Math.max(min, moved));
    } else if (typeof to === 'boolean' && typeof was === 'boolean') {
      if (to !== was) result[field] = to;
    } else if (Array.isArray(to) && Array.isArray(was)) {
      // Items compare by what they are: a condition by its name, an effect by its id.
      const key = (x: unknown): string => (typeof x === 'object' && x !== null ? String((x as { id?: unknown }).id) : String(x));
      const has = (list: unknown[], x: unknown): boolean => list.some((y) => key(y) === key(x));
      const added = (to as unknown[]).filter((x) => !has(was as unknown[], x));
      const removed = (was as unknown[]).filter((x) => !has(to as unknown[], x));
      const list = (Array.isArray(now) ? now : []) as unknown[];
      result[field] = [...list.filter((x) => !has(removed, x)), ...added.filter((x) => !has(list, x))] as StateValue;
    } else if (isMap(to) && isMap(was)) {
      const map: HitDiceUsed = { ...(isMap(now) ? now : {}) };
      for (const size of new Set([...Object.keys(to), ...Object.keys(was)])) {
        const delta = (to[size] ?? 0) - (was[size] ?? 0);
        if (delta !== 0) map[size] = Math.max(0, (map[size] ?? 0) + delta);
      }
      result[field] = map;
    } else {
      result[field] = to;
    }
  }
  return result;
}

/** Shape check of spent hit dice. Whether the dice exist is the server's call. */
export function checkHitDiceUsed(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return 'кубики здоровʼя мусять бути мапою «розмір → витрачено»';
  }
  for (const [size, used] of Object.entries(value as Record<string, unknown>)) {
    if (!/^d\d+$/.test(size)) return `«${size}» — не розмір кубика`;
    if (typeof used !== 'number' || !Number.isInteger(used) || used < 0) {
      return `витрачених кубиків ${size} мусить бути ціле невідʼємне число`;
    }
  }
  return null;
}

/** Spent dice of one size; an absent size means none spent. */
export function usedOf(value: StateValue | undefined, size: string): number {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 0;
  return value[size] ?? 0;
}

/** Server-side check of a rest message. Returns the message or why it was refused. */
export function parseRest(data: unknown): Rest | string {
  if (typeof data !== 'object' || data === null) return 'відпочинок не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'rest') return 'не відпочинок';
  const kind = o['kind'];
  if (kind !== 'short' && kind !== 'long') return 'відпочинок буває коротким або довгим';
  return { type: 'rest', kind };
}

// ─────────────────────────────────────────────────────────────────────────────
// Combat (F-054): the turn order, whose turn it is, which round.
//
// The app never rolls a die. Initiative is a d20 thrown at the table; the person types
// what came up and the app adds the modifier, because the modifier is the part people
// get wrong. Nothing computed is stored (ADR 0003): the log keeps the decisions — the
// fight began, this is what came up, the GM moved the turn on — and the order itself is
// rebuilt from the sheets every time it is asked for.
// ─────────────────────────────────────────────────────────────────────────────

/** Faces of the initiative die. The roll belongs to the person, the modifier to us. */
export const INITIATIVE_DIE = 20;

/** One participant of the fight, as the screens see them. */
export interface Fighter {
  /** Stable within one fight. For a party member it is the character slug. */
  id: string;
  /** A party member, or an enemy from the bestiary (F-055). */
  kind: 'character' | 'enemy';
  /** The character slug for a party member; empty for an enemy. */
  character: string;
  /** Name for sorting and for a screen that has no name of its own. */
  name: string;
  /** Initiative modifier from the sheet — computed on load, never stored. */
  modifier: number;
  /** What came up on the d20, as the person typed it. Null until the die is thrown. */
  roll: number | null;
  /** roll + modifier as the app works it out, or null while the roll is missing. */
  total: number | null;
  /**
   * The sum the person worked out themselves (ADR 0007). Null when the app counts for
   * them. When it is here, it is the number that counts — `total` stays beside it so
   * the GM can see both and decide.
   */
  said: number | null;
  /** Who adds the modifiers for this fighter: the person or the app. */
  counts: WhoCounts;
  /** Dexterity modifier — the tie-break, so an equal total never shuffles by itself. */
  dexterity: number;
  /** Enemies (F-055): the bestiary name and the number at the table — "Pirate 2". */
  monster?: string;
  number?: number;
  /** Enemies: how they look, in words — the only thing a player's screen gets. */
  status?: EnemyStatus;
  /** Enemies: the numbers, for the GM's screen only. Never sent to a player. */
  enemy?: EnemyInfo;
  /**
   * A party member's companion (F-039): it rolls its own initiative, and the two act
   * together on the lesser result — one line of the order, two creatures in it.
   */
  companion?: { id: string; name: string; modifier: number; roll: number | null; total: number | null; said: number | null };
  /**
   * Enemies: conditions on them (F-056). Not a secret — a prone pirate is lying on the
   * floor for everyone to see — so a player's screen gets these.
   */
  conditions?: string[];
}

/** What an enemy looks like from across the table: words, never numbers (F-055). */
export type EnemyStatus = 'цілий' | 'поранений' | 'важко поранений' | 'знешкоджений';

/**
 * One saving throw of an enemy (F-084). The bestiary states a save only when the
 * creature is good at it ("Dex +4"); otherwise the save IS the ability modifier, and
 * `book` says which of the two this is, so the GM can see where the number came from.
 */
export interface EnemySave {
  ability: string;
  /** From the bestiary, or the ability modifier — before any effect. */
  base: number;
  /** What effects add, 0 when none. */
  effect: number;
  /** base + effect: the number the creature rolls with. */
  modifier: number;
  book: boolean;
  /**
   * The bestiary names this save but its number did not come through (the archive holds
   * `["Cha"]` for the Grand Admiral). The ability modifier is used and the screen says
   * the number is in doubt — a silent zero would be worse.
   */
  unclear?: boolean;
  /** Advantage or disadvantage from an effect; both of them cancel out, as in the books. */
  mode?: 'advantage' | 'disadvantage' | 'both';
}

/** An enemy's numbers, from the bestiary — the GM's secret. */
export interface EnemyInfo {
  /** Compendium key of the creature, for the reference page. */
  key: string;
  ac: number;
  /** Hit points left and the maximum. */
  hp: number;
  maxHp: number;
  /** Where the maximum came from: the book's average, or a number the GM rolled. */
  hpFrom: 'average' | 'gm';
  /** The book's dice for hit points, so the GM can roll them by hand: "6d12+18". */
  hpRoll: string;
  challenge: string;
  speed: string;
  /** `mode` — advantage or disadvantage on this attack, from an effect (F-084). */
  attacks: { name: string; toHit: number; text: string; mode?: 'advantage' | 'disadvantage' | 'both' }[];
  /**
   * Everything else the book gives the creature (F-172): traits, reactions, a multiattack.
   * They were thrown away on the way out, and the GM saw a destroyer droid with one gun
   * and nothing else — no shield, no ball form, no multiattack.
   */
  features: { name: string; text: string }[];
  /**
   * What the book says about hurting it and what it notices (F-172): resistances,
   * vulnerabilities, condition immunities, senses, skills, languages. Only the lines the
   * bestiary actually has; a creature it says nothing about carries none.
   */
  notes: { label: string; value: string }[];
  /** All six saves, in the order of the rules (F-084). */
  saves: EnemySave[];
  /** Effects on this creature right now (F-084): the same effects the party gets. */
  effects: HolotableEffect[];
  /** Advantage or disadvantage on this creature's initiative, from an effect (F-084). */
  initiativeMode?: 'advantage' | 'disadvantage' | 'both';
  /** An enemy ship (F-124): `hp` is its hull; these are its shields and armour. */
  ship?: { size: string; tier: number; role: string; shields: number; maxShields: number; damageReduction: number };
}

/** The words for an enemy's state. Half or less is badly hurt; nothing left is down. */
export function enemyStatus(hp: number, maxHp: number): EnemyStatus {
  if (hp <= 0) return 'знешкоджений';
  if (hp >= maxHp) return 'цілий';
  return hp * 2 <= maxHp ? 'важко поранений' : 'поранений';
}

/**
 * The fight as a player's screen gets it (F-055): enemies keep their name and their
 * state in words, and lose every number — initiative included. The order stays as it
 * is, so a player still sees whose turn it is and who comes next.
 */
export function combatForPlayer(combat: CombatState | null): CombatState | null {
  if (combat === null) return null;
  return {
    ...combat,
    order: combat.order.map((f) => {
      if (f.kind !== 'enemy') return f;
      const { enemy: _secret, ...open } = f;
      return { ...open, modifier: 0, roll: null, total: null, said: null, dexterity: 0 };
    }),
  };
}

/** Most of one creature the GM can bring in one go. */
export const MAX_ENEMIES_AT_ONCE = 20;

/** The longest name an enemy may carry, his own ones included (F-188). */
export const ENEMY_NAME_MAX = 60;

/** GM → server: bring creatures from the bestiary into the fight — "Pirate ×3". */
/** The book's ship sizes (SotG, «Starship Size»), smallest first. */
export const ENEMY_SHIP_SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'] as const;
export type EnemyShipSize = (typeof ENEMY_SHIP_SIZES)[number];
/** How many enemy ships come in at once (F-124). */
export const MAX_SHIPS_AT_ONCE = 10;

/** GM → server: enemy ships come into a space fight, generated by the book (F-124). */
export interface EnemyShipsAdd {
  type: 'enemy-ships-add';
  size: EnemyShipSize;
  tier: number;
  count: number;
  /** What the table calls them; each gets a number after it: "Pirate 1", "Pirate 2". */
  name?: string;
}

export function parseEnemyShipsAdd(data: unknown): EnemyShipsAdd | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemy-ships-add') return 'не додавання кораблів';
  const size = o['size'];
  if (typeof size !== 'string' || !(ENEMY_SHIP_SIZES as readonly string[]).includes(size)) return `розмір — один із: ${ENEMY_SHIP_SIZES.join(', ')}`;
  const tier = o['tier'];
  if (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 0 || tier > 5) return 'тір — ціле число від 0 до 5';
  const count = o['count'];
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SHIPS_AT_ONCE) return `скільки — від 1 до ${MAX_SHIPS_AT_ONCE}`;
  const name = o['name'];
  if (name !== undefined && (typeof name !== 'string' || name.trim() === '' || name.length > 40)) return 'назва — від 1 до 40 знаків';
  return { type: 'enemy-ships-add', size: size as EnemyShipSize, tier, count, ...(typeof name === 'string' ? { name: name.trim() } : {}) };
}

export interface EnemiesAdd {
  type: 'enemies-add';
  /** Compendium key or name of the creature; with `own`, the owner's own name. */
  monster: string;
  count: number;
  /** Hit points the GM rolled by hand for each; absent means the book's average. */
  hp?: number;
  /**
   * A statblock of the owner's own, from the story block (F-188). With it the bestiary is
   * not consulted at all: the numbers he wrote are the numbers of the fight. Only what he
   * pressed travels, so nothing of the story reaches the log until he presses.
   */
  own?: StoryStatblock;
}

/** GM → server: damage (positive) or healing (negative) to one enemy. */
export interface EnemyDamage {
  type: 'enemy-damage';
  enemy: string;
  amount: number;
}

/** GM → server: the conditions on one enemy, the whole list (F-056). */
export interface EnemyConditions {
  type: 'enemy-conditions';
  enemy: string;
  conditions: string[];
}

export function parseEnemyConditions(data: unknown): EnemyConditions | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemy-conditions') return 'не умови ворога';
  const enemy = o['enemy'];
  if (typeof enemy !== 'string' || enemy === '') return 'не вказано ворога';
  const problem = checkConditions(o['conditions']);
  if (problem !== null) return problem;
  return { type: 'enemy-conditions', enemy, conditions: (o['conditions'] as string[]).map((c) => c.trim()) };
}

/**
 * What an effect on an enemy may touch (F-084). Shorter than a character's list on
 * purpose: a creature has no sheet, so the app can only honestly promise the numbers
 * its own line shows — the six saves, armour class, initiative and its attacks. The
 * rest would be a silent zero, and a silent zero is worse than a refusal.
 */
export const ENEMY_EFFECT_TARGETS: string[] = [
  ...ABILITY_NAMES.map((a) => `save:${a}`),
  'armorClass', 'initiative', 'attacks',
];

/**
 * What is wrong with this list of effects for an ENEMY, in words — or null when it is
 * fine. On top of the ordinary check: the target must be one the enemy's line shows,
 * and armour class takes no advantage or disadvantage, because nobody rolls it.
 */
export function checkEnemyEffects(value: unknown): string | null {
  const problem = checkEffects(value);
  if (problem !== null) return problem;
  for (const e of value as HolotableEffect[]) {
    if (!ENEMY_EFFECT_TARGETS.includes(e.target)) {
      return 'на ворога ефект кладуть на сейв, КБ, ініціативу або атаки';
    }
    if (e.target === 'armorClass' && e.mode !== undefined) return 'КБ не кидають — перевага чи недолік тут нічого не значить';
  }
  return null;
}

/** GM → server: the effects on one enemy, the whole list (F-084). */
export interface EnemyEffects {
  type: 'enemy-effects';
  enemy: string;
  effects: HolotableEffect[];
}

export function parseEnemyEffects(data: unknown): EnemyEffects | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemy-effects') return 'не ефекти ворога';
  const enemy = o['enemy'];
  if (typeof enemy !== 'string' || enemy === '') return 'не вказано ворога';
  const problem = checkEnemyEffects(o['effects']);
  if (problem !== null) return problem;
  return { type: 'enemy-effects', enemy, effects: o['effects'] as HolotableEffect[] };
}

/** GM → server: an enemy leaves the fight — fled, or no longer worth a line. */
export interface EnemyRemove {
  type: 'enemy-remove';
  enemy: string;
}

export function parseEnemiesAdd(data: unknown): EnemiesAdd | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemies-add') return 'не додавання ворогів';
  const monster = o['monster'];
  // A key from the bestiary ("trooper-captain"), a name from it, or a name of the owner's
  // own out of the story (F-188): the compendium matches name and key alike, and a name
  // it does not know is refused one layer up, where the bestiary actually is.
  if (typeof monster !== 'string' || monster.trim() === '' || monster.length > ENEMY_NAME_MAX) {
    return 'не вказано, кого додати';
  }
  const count = o['count'];
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_ENEMIES_AT_ONCE) {
    return `скільки — від 1 до ${MAX_ENEMIES_AT_ONCE}`;
  }
  const hp = o['hp'];
  if (hp !== undefined && (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 1 || hp > 9999)) {
    return 'ХП — ціле число від 1';
  }
  let own: StoryStatblock | undefined;
  if (o['own'] !== undefined) {
    const checked = checkStoryStatblock(o['own']);
    if (typeof checked === 'string') return checked;
    own = checked;
  }
  return {
    type: 'enemies-add', monster: monster.trim(), count,
    ...(hp === undefined ? {} : { hp }), ...(own === undefined ? {} : { own }),
  };
}

export function parseEnemyDamage(data: unknown): EnemyDamage | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemy-damage') return 'не шкода ворогу';
  const enemy = o['enemy'];
  const amount = o['amount'];
  if (typeof enemy !== 'string' || enemy === '') return 'не вказано ворога';
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 9999) {
    return 'шкода — ціле число, не нуль';
  }
  return { type: 'enemy-damage', enemy, amount };
}

export function parseEnemyRemove(data: unknown): EnemyRemove | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'enemy-remove') return 'не прибирання ворога';
  const enemy = o['enemy'];
  if (typeof enemy !== 'string' || enemy === '') return 'не вказано ворога';
  return { type: 'enemy-remove', enemy };
}

/** The fight itself. Rebuilt from the log, so a reload or a power cut loses nothing. */
export interface CombatState {
  round: number;
  /** Id of the fighter whose turn it is. Null until the first die is thrown. */
  turn: string | null;
  /** Everyone in the fight, already in turn order. */
  order: Fighter[];
  /** A fight between ships, not on the ground (F-123). */
  space?: boolean;
  /**
   * The last attack a party member typed on their phone (F-057): the GM decides whether
   * it hits. Both numbers, as everywhere a die is rolled (ADR 0007).
   */
  lastAttack?: LastAttack;
  /** The last thing thrown at the enemy, until the GM is done with it (F-149). */
  lastThrow?: ThrownItem;
  /**
   * When each turn of this fight began (F-183), in the order they were taken. The log
   * has it already — this carries it to the GM's screen, so an empty turn can be seen.
   */
  turns?: { id: string; round: number; at: number }[];
  /** What the GM wrote down about a turn after the fact (F-183), by "<round>:<id>". */
  noted?: Record<string, string>;
}

/** One attack roll from a phone: what came up, what the person made of it, and our sum. */
export interface LastAttack {
  character: string;
  weapon: string;
  round: number;
  roll: number;
  /** The sum the person worked out, when they count (ADR 0007). */
  said: number | null;
  /** roll + the to-hit bonus from the sheet — the app's number, for the GM to compare. */
  total: number | null;
  counts: WhoCounts;
}

/** Player → server: an attack roll from the "your turn" screen (F-057). */
export interface AttackRoll {
  type: 'attack-roll';
  character: string;
  /** The attack's name exactly as on the sheet. */
  weapon: string;
  roll: number;
  said?: number;
}

/** Player (or GM) → server: this turn is over, move on (F-057). */
export interface TurnDone {
  type: 'turn-done';
}

export function parseAttackRoll(data: unknown): AttackRoll | string {
  if (typeof data !== 'object' || data === null) return 'атака не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'attack-roll') return 'не атака';
  const character = o['character'];
  const weapon = o['weapon'];
  if (typeof character !== 'string' || character === '') return 'не вказано персонажа';
  if (typeof weapon !== 'string' || weapon === '' || weapon.length > 80) return 'не вказано зброю';
  const problem = checkInitiativeRoll(o['roll']);
  if (problem !== null) return problem;
  const attack: AttackRoll = { type: 'attack-roll', character, weapon, roll: o['roll'] as number };
  if (o['said'] !== undefined) {
    const trouble = checkDeclaredTotal(o['said']);
    if (trouble !== null) return trouble;
    attack.said = o['said'] as number;
  }
  return attack;
}

/**
 * How many turns until this fighter's, counting from the current one; 0 when it is theirs.
 * A downed enemy is passed over (F-096), so it is not counted either.
 */
export function turnsUntil(combat: CombatState, id: string): number | null {
  const queue = rotation(combat);
  const mine = queue.findIndex((f) => f.id === id);
  if (mine === -1) return null;
  const now = queue.findIndex((f) => f.id === combat.turn);
  if (now === -1) return queue.slice(0, mine).filter((f) => !skipsTurn(f)).length;
  let turns = 0;
  for (let i = now; i !== mine; ) {
    i = (i + 1) % queue.length;
    if (!skipsTurn(queue[i] as Fighter)) turns += 1;
  }
  return turns;
}

/** GM → server: the fight begins. The party goes into the order; rolls come next. */
export interface CombatStart {
  type: 'combat-start';
  /** A fight between ships (F-123); absent — on the ground. */
  space?: boolean;
}

/** Checks a start of a fight: on the ground, or in space (F-123). */
export function parseCombatStart(data: unknown): CombatStart | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'combat-start') return 'не початок бою';
  if (o['space'] !== undefined && typeof o['space'] !== 'boolean') return 'космічний бій — так чи ні';
  return o['space'] === true ? { type: 'combat-start', space: true } : { type: 'combat-start' };
}

/**
 * Player → server: what came up on their d20. The GM may send it for whoever is not at
 * the table — that is one of the reasons the rights are checked per character.
 */
export interface CombatRoll {
  type: 'combat-roll';
  character: string;
  roll: number;
  /** The total the person worked out, when they are the one counting (ADR 0007). */
  said?: number;
}

/** GM → server: move the turn on, or step back when the button was pressed too early. */
export interface CombatTurn {
  type: 'combat-turn';
  direction: 'next' | 'back';
}

/** GM → server: the fight is over. The order goes away; hit points stay as they are. */
export interface CombatEnd {
  type: 'combat-end';
  /**
   * Conditions the GM ticked to take off as the fight ends (F-059). The books do not say
   * which conditions last "until the end of the fight", so the GM decides, one by one.
   */
  clear?: { character: string; condition: string }[];
}

export function parseCombatEnd(data: unknown): CombatEnd | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'combat-end') return 'не кінець бою';
  const clear = o['clear'];
  if (clear === undefined) return { type: 'combat-end' };
  if (!Array.isArray(clear) || clear.length > 60) return 'список умов, які зняти, — не той';
  for (const c of clear) {
    if (typeof c !== 'object' || c === null) return 'список умов, які зняти, — не той';
    const x = c as Record<string, unknown>;
    if (typeof x['character'] !== 'string' || typeof x['condition'] !== 'string') return 'список умов, які зняти, — не той';
  }
  return { type: 'combat-end', clear: clear as { character: string; condition: string }[] };
}

/**
 * What a fight came to (F-059) — worked out from the log every time it is shown, never
 * stored (ADR 0003): how many rounds, who lost and healed how much, who went down, and
 * which creatures were there.
 */
export interface FightSummary {
  startedAt: number;
  endedAt: number;
  rounds: number;
  party: { character: string; lost: number; healed: number; fell: boolean }[];
  /** Creatures that took part, by name and how many: "Sith Probe Droid ×2". */
  enemies: { name: string; count: number }[];
}

/** Server → everyone: a fight just ended — here is what it came to. */
export interface FightSummaryMessage {
  type: 'fight-summary';
  summary: FightSummary;
}

/** Server → everyone: the fight as it stands, or null when there is no fight. */
export interface CombatMessage {
  type: 'combat';
  combat: CombatState | null;
}

/** What a combat line of the log can say. */
export type CombatEventType =
  | 'combat.started' | 'combat.rolled' | 'combat.turn' | 'combat.ended'
  // F-055: enemies come in, take damage, leave.
  | 'combat.enemies-added' | 'combat.enemy-hp' | 'combat.enemy-removed'
  // F-056: conditions on an enemy.
  | 'combat.enemy-conditions'
  // F-084: effects on an enemy.
  | 'combat.enemy-effects'
  // F-057: an attack typed on the "your turn" screen.
  | 'combat.attack'
  // F-124: enemy ships come into a space fight; a ship's state after a hit.
  | 'combat.enemy-ships-added' | 'combat.enemy-ship'
  // F-149: a thing thrown at the enemy, and the GM saying he is done with it.
  | 'combat.thrown' | 'combat.throw-done'
  // F-183: what happened on a turn, written down after the fact by the GM.
  | 'combat.noted';

/**
 * A combat line of the log (ADR 0002), living in the same file as the state lines and
 * appended the same way. It holds decisions only, never the order itself.
 */
export interface CombatEvent {
  id: string;
  at: number;
  author: Author;
  type: CombatEventType;
  /** combat.started: the party members in the fight, by slug. */
  characters?: string[];
  /** combat.started: a fight between ships (F-123). */
  space?: boolean;
  /** combat.rolled: whose initiative it is. */
  character?: string;
  /** combat.rolled: the d20 as the person typed it. */
  roll?: number;
  /** combat.rolled: the total the person worked out themselves (ADR 0007). */
  said?: number;
  /** combat.turn: whose turn it is now, and which round. */
  turn?: string | null;
  round?: number;
  /**
   * combat.enemies-added: who came in. `hp` only when the GM rolled it by hand — the
   * book's average is computed, never stored (ADR 0003).
   */
  enemies?: {
    id: string; monster: string; number: number; hp?: number;
    /**
     * F-188: a statblock of the owner's own, out of the story block. It travels in the
     * event because it has no other source — the story folder is not in the repository
     * and he edits it mid-session, so a restart has nowhere else to read it from. This
     * is not a computed value (ADR 0003): the numbers are his own choice, like the hit
     * points he rolls by hand beside them.
     */
    own?: StoryStatblock;
  }[];
  /** combat.enemy-ships-added: the generated ships — a size, a tier and a name, nothing computed. */
  ships?: { id: string; name: string; number: number; size: EnemyShipSize; tier: number }[];
  /** combat.enemy-ship: the ship's state after a hit or a repair. */
  shipTo?: ShipState;
  /** combat.enemy-hp, combat.enemy-removed: which enemy. */
  enemy?: string;
  /** combat.enemy-hp: hit points lost before and after — the pair that makes undo free. */
  from?: number;
  to?: number;
  /** combat.attack: the attack's name on the sheet. */
  weapon?: string;
  /** combat.thrown: what was thrown, and the sum the person typed (F-149). */
  item?: string;
  total?: number;
  /** combat.thrown: the item's own line, copied so the log reads without the file. */
  throwDamage?: string;
  throwSave?: { ability: string; dc: number };
  throwArea?: string;
  /** combat.enemy-conditions: the list before and after. */
  conditionsFrom?: string[];
  conditionsTo?: string[];
  /** combat.enemy-effects: the list before and after — the pair that makes undo free. */
  effectsFrom?: HolotableEffect[];
  effectsTo?: HolotableEffect[];
  /**
   * combat.noted (F-183): what the GM says happened on a turn that left no trace, and
   * whose turn in which round it was. An empty `what` takes the note back — the log is
   * only ever appended to (ADR 0002).
   */
  what?: string;
}

/** GM → server: write down what happened on a turn that left no trace (F-183). */
export interface CombatNote {
  type: 'combat-note';
  /** Whose turn, by the fighter's id in the order. */
  turn: string;
  round: number;
  /** What happened, in a few words. Empty takes the note back. */
  what: string;
}

export function parseCombatNote(data: unknown): CombatNote | string {
  if (typeof data !== 'object' || data === null) return 'запис не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'combat-note') return 'не запис ходу';
  const turn = o['turn'];
  const round = o['round'];
  const what = o['what'];
  if (typeof turn !== 'string' || turn === '') return 'не вказано, чий хід';
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 1) return 'раунд — ціле число від 1';
  if (typeof what !== 'string' || what.length > 80) return 'запис — до 80 знаків';
  return { type: 'combat-note', turn, round, what: what.trim() };
}

/** Where a turn's trail is kept, in the state and in the notes: "<round>:<fighter id>". */
export const turnKey = (round: number, fighter: string): string => `${String(round)}:${fighter}`;

/**
 * Which turns of this fight left no trace (F-183). Eleven of the twelve turns of the
 * first real fight left none: the app cannot know what a player said out loud, and must
 * not guess it (ADR 0007) — but it never showed that the turn had gone by empty either,
 * and at the end of the evening there was nothing to count the spending from.
 *
 * A turn counts as written down when something of that fighter's landed in it: an attack
 * typed on the phone, a change to their sheet, or the GM's own note after the fact.
 */
export function emptyTurn(
  combat: { turns?: { id: string; round: number; at: number }[]; noted?: Record<string, string> },
  fighter: { id: string; character?: string },
  round: number,
  events: { at: number; character?: string }[] = [],
): boolean {
  if ((combat.noted ?? {})[turnKey(round, fighter.id)] !== undefined) return false;
  const turns = combat.turns ?? [];
  const at = turns.findIndex((t) => t.id === fighter.id && t.round === round);
  if (at === -1) return false;
  const from = turns[at]?.at ?? 0;
  const until = turns[at + 1]?.at ?? Number.MAX_SAFE_INTEGER;
  const slug = fighter.character ?? '';
  return !events.some((e) => e.character === slug && e.at >= from && e.at < until);
}

/** A line of the log: character state, the fight, a handout, an NPC, the scene. */
export type LogLine = GameEvent | CombatEvent | HandoutLine | NpcEvent | SceneEvent | ShipEvent | ShipCrewEvent | RawEvent | LevelLine | QuestionLine | ChatLine;

// ─────────────────────────────────────────────────────────────────────────────
// The ship at the table (F-060). A ship is a living thing like a character: its state
// changes in the same log, by its own lines, and every screen sees it.

/** What changes on a ship during a session. Its own field set: a ship has no hit points. */
export const SHIP_FIELDS = [
  'hullPointsLost', 'shieldPointsLost', 'fuelUsed', 'powerDiceUsed', 'conditions',
  // Space combat (F-063): levels of system damage, and destruction saves at 0 hull.
  'systemDamage', 'destructionSaves',
] as const;
export type ShipField = (typeof SHIP_FIELDS)[number];

export interface ShipPowerUsed {
  central?: number;
  systems?: Record<string, number>;
}

export interface ShipState {
  hullPointsLost?: number;
  shieldPointsLost?: number;
  fuelUsed?: number;
  powerDiceUsed?: ShipPowerUsed;
  conditions?: string[];
  /** Levels of system damage, 0 to 6 — the ship's exhaustion (F-063). */
  systemDamage?: number;
  /** Destruction saving throws while at 0 hull (F-063). */
  destructionSaves?: { successes: number; failures: number };
}

/** A line of the log: a change to a ship, with from/to pairs like a character's. */
export interface ShipEvent {
  id: string;
  at: number;
  author: Author;
  type: 'ship.changed';
  ship: string;
  changes: { field: ShipField; from: unknown; to: unknown }[];
  note?: string;
}

export function isShipEvent(line: LogLine): line is ShipEvent {
  return line.type === 'ship.changed';
}

/**
 * A line of the log: who sits at which station (F-061). The ship's own sheet says who
 * sits where at the start; from then on the GM moves people around the table, and that
 * is a choice, so it lives in the log like any other (ADR 0002). Both sides of every
 * change are written down, so taking a seating back is free.
 */
export interface ShipCrewEvent {
  id: string;
  at: number;
  author: Author;
  type: 'ship.crew';
  ship: string;
  changes: { deployment: string; from: string | null; to: string | null }[];
  note?: string;
}

export function isShipCrewEvent(line: LogLine): line is ShipCrewEvent {
  return line.type === 'ship.crew';
}

/** The numbers of a ship, worked out by the engine from its sheet (ADR 0003). */
export interface ShipSummary {
  name: string;
  slug: string;
  size: string;
  tier: number;
  role: string;
  model?: string;
  abilities: Record<string, { score: number; modifier: number }>;
  hull: { max: number; dice: { count: number; size: string } };
  shields: { max: number; regeneration: number; capacity: string } | null;
  armorClass: number;
  damageReduction: number;
  speed: number | null;
  turning: number | null;
  savingThrows: Record<string, { modifier: number; proficient: boolean }>;
  weaponAbilityModifier: number;
  weapons: { name: string; damage: string; damageType: string; mounting: string; turret: boolean; range: { normal: number; long: number } | null; properties: string[] }[];
  power: { die: string; recovery: string; central: number; perSystem: number };
  cargoTons: number | null;
  fuelCapacity: number | null;
  minimumCrew: number | null;
  suites: { used: number; max: number; capacity: number | null };
  modificationSlots: { used: number; max: number };
  /** Who is at which station. */
  crew: { character: string; deployment: string }[];
  warnings: string[];
}

/**
 * One deployment of one character, as a screen needs it (F-031): the station, the rank,
 * and what was picked there. `allowed` is what the rank grants by the book, so the sheet
 * can say when the two disagree instead of hiding it.
 */
export interface DeploymentSummary {
  deployment: string;
  rank: number;
  specialty: boolean;
  techniques: string[];
  ventures: string[];
  /** What the rank grants by the book — so a screen can say the rule, not only the list. */
  allowed: { techniques: number; ventures: number };
}

/** The five systems power dice can be stored in, as the book names them. */
export const SHIP_SYSTEM_NAMES = ['communications', 'engines', 'shields', 'sensors', 'weapons'] as const;

/** Server → every screen: each ship's numbers and its state now. */
export interface ShipsMessage {
  type: 'ships';
  ships: Record<string, { summary: ShipSummary; state: ShipState }>;
  /** What each level of system damage does, from the book's table (F-063). */
  systemDamageLevels?: string[];
}

/** GM → server: damage to a ship. The shields take it first, the hull what is left. */
export interface ShipDamage {
  type: 'ship-damage';
  ship: string;
  amount: number;
  /** One of `SHIP_DAMAGE_TYPES`; energy when absent (F-063). */
  damageType?: string;
  attack?: boolean;
  critical?: boolean;
  disable?: boolean;
}

/** GM → server: set some of a ship's state — a repair, shields back, fuel, power dice. */
export interface ShipSet {
  type: 'ship-set';
  ship: string;
  changes: ShipState;
}

export function parseShipDamage(data: unknown): ShipDamage | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'ship-damage') return 'не шкода кораблю';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  const amount = o['amount'];
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 100_000) return 'шкода — ціле число від 1';
  const type = o['damageType'] ?? 'energy';
  if (typeof type !== 'string' || SHIP_DAMAGE_TYPES[type] === undefined) return 'такого типу шкоди немає';
  for (const flag of ['attack', 'critical', 'disable']) {
    if (o[flag] !== undefined && typeof o[flag] !== 'boolean') return `«${flag}» — так або ні`;
  }
  return {
    type: 'ship-damage', ship: o['ship'], amount, ...(type === 'energy' ? {} : { damageType: type }),
    ...(o['attack'] === true ? { attack: true } : {}),
    ...(o['critical'] === true ? { critical: true } : {}),
    ...(o['disable'] === true ? { disable: true } : {}),
  };
}

/**
 * GM → server: seat someone at a station, or free it with null (F-061). One station
 * holds one person, and one person holds one station on a ship: seating someone who is
 * already aboard moves them, it does not clone them.
 */
export interface CrewSet {
  type: 'crew-set';
  ship: string;
  deployment: string;
  character: string | null;
}

export function parseCrewSet(data: unknown): CrewSet | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'crew-set') return 'не посадка на станцію';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  const deployment = o['deployment'];
  if (typeof deployment !== 'string' || !(DEPLOYMENTS as readonly string[]).includes(deployment)) {
    return 'такої станції на кораблі немає';
  }
  const character = o['character'];
  if (character !== null && (typeof character !== 'string' || character === '' || character.length > 64)) {
    return 'персонаж — слаґ або нічого';
  }
  return { type: 'crew-set', ship: o['ship'], deployment, character };
}

export function parseShipSet(data: unknown): ShipSet | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'ship-set') return 'не зміна корабля';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  const changes = o['changes'];
  if (typeof changes !== 'object' || changes === null || Array.isArray(changes)) return 'зміни корабля — обʼєкт';
  const keys = Object.keys(changes);
  if (keys.length === 0 || !keys.every((k) => (SHIP_FIELDS as readonly string[]).includes(k))) return 'такого поля в корабля немає';
  return { type: 'ship-set', ship: o['ship'], changes: changes as ShipState };
}

/**
 * Whether a ship's state stays inside what the ship can hold: nothing lost below zero
 * or past the maximum, power dice only in the five systems. Null when it does.
 */
export function checkShipState(state: ShipState, ship: ShipSummary): string | null {
  const whole = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
  if (state.hullPointsLost !== undefined && (!whole(state.hullPointsLost) || state.hullPointsLost > ship.hull.max)) {
    return `втрачений корпус — від 0 до ${ship.hull.max}`;
  }
  const shields = ship.shields?.max ?? 0;
  if (state.shieldPointsLost !== undefined && (!whole(state.shieldPointsLost) || state.shieldPointsLost > shields)) {
    return `втрачені щити — від 0 до ${shields}`;
  }
  const fuel = ship.fuelCapacity ?? 0;
  if (state.fuelUsed !== undefined && (!whole(state.fuelUsed) || state.fuelUsed > fuel)) return `витрачене паливо — від 0 до ${fuel}`;
  if (state.powerDiceUsed !== undefined) {
    const p = state.powerDiceUsed;
    if (typeof p !== 'object' || p === null || Array.isArray(p)) return 'кубики живлення — обʼєкт';
    if (p.central !== undefined && (!whole(p.central) || p.central > ship.power.central)) return `центральних кубиків — від 0 до ${ship.power.central}`;
    const systems = p.systems ?? {};
    if (typeof systems !== 'object' || systems === null || Array.isArray(systems)) return 'кубики систем — обʼєкт';
    for (const [system, used] of Object.entries(systems)) {
      if (!(SHIP_SYSTEM_NAMES as readonly string[]).includes(system)) return `системи «${system}» немає`;
      if (!whole(used) || used > ship.power.perSystem) return `кубиків у системі ${system} — від 0 до ${ship.power.perSystem}`;
    }
  }
  if (state.systemDamage !== undefined && (!whole(state.systemDamage) || state.systemDamage > 6)) return 'пошкодження систем — від 0 до 6';
  if (state.destructionSaves !== undefined) {
    const d = state.destructionSaves;
    if (typeof d !== 'object' || d === null || !whole(d.successes) || !whole(d.failures) || d.successes > 3 || d.failures > 3) {
      return 'кидки на руйнування — від 0 до 3';
    }
  }
  if (state.conditions !== undefined) return checkConditions(state.conditions);
  return null;
}

// ─── Space combat (F-063) ────────────────────────────────────────────────────

/** Conditions of a ship that the rules name: at 0 hull, stabilised, gone. */
export const SHIP_DISABLED = 'Disabled';
export const SHIP_STABLE = 'Stable';
export const SHIP_DESTROYED = 'Destroyed';

/**
 * How each damage type lands on a ship, from the book's list ("Acid damage is less
 * effective against shields, dealing only half damage to shields…"). 1 — in full,
 * 0.5 — half, 0 — none. Sonic counts as in space: the fights at this table are.
 */
export const SHIP_DAMAGE_TYPES: Record<string, { shields: number; hull: number }> = {
  energy: { shields: 1, hull: 1 },
  kinetic: { shields: 1, hull: 1 },
  force: { shields: 1, hull: 1 },
  true: { shields: 1, hull: 1 },
  acid: { shields: 0.5, hull: 1 },
  cold: { shields: 0.5, hull: 1 },
  fire: { shields: 0.5, hull: 1 },
  ion: { shields: 1, hull: 0.5 },
  lightning: { shields: 1, hull: 0.5 },
  necrotic: { shields: 0.5, hull: 0.5 },
  poison: { shields: 0, hull: 0 },
  psychic: { shields: 0, hull: 0 },
  sonic: { shields: 0, hull: 0 },
};

/**
 * Hull and shield maxima as they stand: system damage level 4 halves "hit point
 * maximum, shield point maximum, and shield regeneration rate".
 */
export function shipMaxima(ship: ShipSummary, state: ShipState): { hull: number; shields: number; regeneration: number } {
  const halved = (state.systemDamage ?? 0) >= 4;
  const cut = (n: number): number => (halved ? Math.floor(n / 2) : n);
  return { hull: cut(ship.hull.max), shields: cut(ship.shields?.max ?? 0), regeneration: cut(ship.shields?.regeneration ?? 0) };
}

export interface ShipDamageOptions {
  type?: string;
  /** Hit by an attack roll: the armour's damage reduction applies ("never below 1"). */
  attack?: boolean;
  critical?: boolean;
  /** The attacker chose to disable rather than destroy (primary or secondary weapon). */
  disable?: boolean;
}

const withCondition = (list: string[] | undefined, add: string[], drop: string[] = []): string[] => {
  const out = (list ?? []).filter((c) => !drop.includes(c));
  for (const c of add) if (!out.includes(c)) out.push(c);
  return out;
};

/**
 * Damage as the book deals it (SotG, «Damage and Repairs»): the armour takes its part off
 * a hit; the shields take the damage first, each type at its own rate; what gets past
 * them goes to the hull at the hull's rate. At 0 hull the ship is disabled with a level of
 * system damage — or destroyed when the damage left over reaches the hull maximum; ion
 * only disables. A ship already at 0 hull takes a level of system damage for any damage
 * (two for a critical hit) and is destroyed by damage reaching its hull maximum.
 */
export function shipDamage(
  state: ShipState,
  ship: ShipSummary,
  amount: number,
  options: ShipDamageOptions = {},
): { changes: ShipState; shields: number; hull: number; outcome: string[] } {
  const type = options.type ?? 'energy';
  const rate = SHIP_DAMAGE_TYPES[type] ?? { shields: 1, hull: 1 };
  const max = shipMaxima(ship, state);
  const outcome: string[] = [];
  let raw = amount;
  if (options.attack === true && ship.damageReduction > 0 && raw > 0) {
    raw = Math.max(1, raw - ship.damageReduction);
    outcome.push(`броня −${amount - raw}`);
  }
  const lostShields = state.shieldPointsLost ?? 0;
  const lostHull = state.hullPointsLost ?? 0;
  const shieldsLeft = Math.max(0, max.shields - lostShields);
  // How much of the raw damage the shields soak up, and what that costs them.
  const toShields = rate.shields === 0 ? 0 : Math.min(shieldsLeft, Math.floor(raw * rate.shields));
  const absorbed = rate.shields === 0 ? 0 : toShields === shieldsLeft ? Math.min(raw, Math.ceil(shieldsLeft / rate.shields)) : raw;
  const past = raw - absorbed;
  const hullDamage = Math.floor(past * rate.hull);
  const hullLeft = Math.max(0, max.hull - lostHull);
  const toHull = Math.min(hullDamage, hullLeft);

  const changes: ShipState = {};
  if (toShields > 0) changes.shieldPointsLost = lostShields + toShields;
  if (toHull > 0) changes.hullPointsLost = lostHull + toHull;

  const conditions = state.conditions ?? [];
  const level = state.systemDamage ?? 0;
  if (hullLeft === 0 && hullDamage > 0 && !conditions.includes(SHIP_DESTROYED)) {
    // Already down: any damage hurts the systems, and stability is gone.
    if (hullDamage >= max.hull && type !== 'ion') {
      changes.conditions = withCondition(conditions, [SHIP_DESTROYED], [SHIP_STABLE]);
      outcome.push('корабель знищено');
    } else {
      changes.systemDamage = Math.min(6, level + (options.critical === true ? 2 : 1));
      changes.conditions = withCondition(conditions, [SHIP_DISABLED], [SHIP_STABLE]);
      outcome.push(`пошкодження систем ${changes.systemDamage}`);
    }
  } else if (hullLeft > 0 && toHull === hullLeft) {
    const overflow = hullDamage - hullLeft;
    if (type === 'ion' || options.disable === true) {
      changes.conditions = withCondition(conditions, [SHIP_DISABLED, SHIP_STABLE]);
      outcome.push('вимкнено й стабільно');
    } else if (overflow >= max.hull) {
      changes.conditions = withCondition(conditions, [SHIP_DESTROYED]);
      outcome.push('корабель знищено');
    } else {
      changes.systemDamage = Math.min(6, level + 1);
      changes.conditions = withCondition(conditions, [SHIP_DISABLED]);
      changes.destructionSaves = { successes: 0, failures: 0 };
      outcome.push(`корпус 0 — вимкнено, пошкодження систем ${changes.systemDamage}`);
    }
  }
  return { changes, shields: toShields, hull: toHull, outcome };
}

/**
 * The start of the ship's turn (step 4 of the book's order of combat): "the ship's
 * reactor replenishes power dice" — into central storage, up to what it holds — and, if
 * the crew so decides, the shields regenerate by their rate. `recovered` is the number
 * the reactor gave when its recovery is a roll (1d2); a plain number needs nothing.
 */
export function shipTurnStart(
  state: ShipState,
  ship: ShipSummary,
  regenerate: boolean,
  recovered?: number,
): { changes: ShipState; outcome: string[] } {
  const changes: ShipState = {};
  const outcome: string[] = [];
  const fixed = /^\d+$/.test(ship.power.recovery) ? Number(ship.power.recovery) : null;
  const gain = fixed ?? recovered ?? 0;
  const used = state.powerDiceUsed ?? {};
  const back = Math.min(gain, used.central ?? 0);
  if (back > 0) {
    changes.powerDiceUsed = { ...used, central: (used.central ?? 0) - back };
    outcome.push(`реактор +${back} у центр`);
  } else if (gain > 0) {
    outcome.push('центр повний');
  }
  const disabled = (state.conditions ?? []).includes(SHIP_DISABLED);
  if (regenerate && ship.shields !== null && !disabled) {
    const lost = state.shieldPointsLost ?? 0;
    const restored = Math.min(lost, shipMaxima(ship, state).regeneration);
    if (restored > 0) {
      changes.shieldPointsLost = lost - restored;
      outcome.push(`щити +${restored}`);
    }
  }
  return { changes, outcome };
}

/**
 * A destruction saving throw: "Roll a d20. If the roll is 10 or higher, you succeed…
 * On a failure, your ship suffers 1 level of system damage… a 1 counts as two failures…
 * If you roll a 20, your ship regains 1 hull point." Three successes — stable. The roll is
 * the die alone: it "isn't tied to any ability score", so there is nothing to add.
 */
export function shipDestructionSave(state: ShipState, ship: ShipSummary, roll: number): { changes: ShipState; outcome: string } {
  const saves = state.destructionSaves ?? { successes: 0, failures: 0 };
  const level = state.systemDamage ?? 0;
  const conditions = state.conditions ?? [];
  if (roll === 20) {
    return {
      changes: {
        hullPointsLost: Math.max(0, shipMaxima(ship, state).hull - 1),
        destructionSaves: { successes: 0, failures: 0 },
        conditions: withCondition(conditions, [], [SHIP_DISABLED, SHIP_STABLE]),
      },
      outcome: '20 — корабель отримує 1 корпусу',
    };
  }
  if (roll >= 10) {
    const successes = saves.successes + 1;
    if (successes >= 3) {
      return {
        changes: { destructionSaves: { successes: 0, failures: 0 }, conditions: withCondition(conditions, [SHIP_STABLE]) },
        outcome: 'третій успіх — корабель стабільний',
      };
    }
    return { changes: { destructionSaves: { ...saves, successes } }, outcome: `успіх ${successes} з 3` };
  }
  const hurt = roll === 1 ? 2 : 1;
  const systemDamage = Math.min(6, level + hurt);
  return {
    changes: { destructionSaves: { ...saves, failures: Math.min(3, saves.failures + hurt) }, systemDamage },
    outcome: roll === 1 ? `1 — два провали, пошкодження систем ${systemDamage}` : `провал, пошкодження систем ${systemDamage}`,
  };
}

/** Not a storage: where a used die goes, and where a returned one comes from. */
export const POWER_SPENT = 'spent';

/**
 * One power die, one step: moved between central storage and a system — "the crew
 * determines how these dice are distributed through the power coupling" — or spent from a
 * storage (`to: 'spent'`), or put back into one (`from: 'spent'`). Always relative to the
 * state of the moment, so two people doing it at once never undo each other. Null — no
 * such step: no die there, or no room here.
 */
export function shipPowerMove(state: ShipState, ship: ShipSummary, from: string, to: string): ShipState | null {
  const pools = ['central', ...SHIP_SYSTEM_NAMES] as string[];
  const known = (p: string): boolean => p === POWER_SPENT || pools.includes(p);
  if (from === to || !known(from) || !known(to)) return null;
  const used = { central: state.powerDiceUsed?.central ?? 0, systems: { ...(state.powerDiceUsed?.systems ?? {}) } };
  const capacity = (pool: string): number => (pool === 'central' ? ship.power.central : ship.power.perSystem);
  const spent = (pool: string): number => (pool === 'central' ? used.central : (used.systems[pool] ?? 0));
  const set = (pool: string, n: number): void => {
    if (pool === 'central') used.central = n;
    else used.systems[pool] = n;
  };
  if (from !== POWER_SPENT && capacity(from) - spent(from) < 1) return null;
  if (to !== POWER_SPENT && spent(to) < 1) return null;
  if (from !== POWER_SPENT) set(from, spent(from) + 1);
  if (to !== POWER_SPENT) set(to, spent(to) - 1);
  return { powerDiceUsed: used };
}

/** GM → server: the ship's turn starts. */
export interface ShipTurn {
  type: 'ship-turn';
  ship: string;
  regenerate: boolean;
  /** What the reactor gave, when its recovery is a roll. */
  recovered?: number;
}

/** GM → server: a destruction saving throw — the d20 alone. */
export interface ShipDestructionSave {
  type: 'ship-destruction-save';
  ship: string;
  roll: number;
}

/** GM or a crew member → server: move a power die between storages. */
export interface ShipPower {
  type: 'ship-power';
  ship: string;
  from: string;
  to: string;
}

export function parseShipTurn(data: unknown): ShipTurn | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'ship-turn') return 'не хід корабля';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  if (typeof o['regenerate'] !== 'boolean') return 'регенерація щитів — так або ні';
  const r = o['recovered'];
  if (r !== undefined && (typeof r !== 'number' || !Number.isInteger(r) || r < 0 || r > 20)) return 'відновлені кубики — ціле число';
  return { type: 'ship-turn', ship: o['ship'], regenerate: o['regenerate'], ...(r === undefined ? {} : { recovered: r as number }) };
}

export function parseShipDestructionSave(data: unknown): ShipDestructionSave | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'ship-destruction-save') return 'не кидок на руйнування';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  const problem = checkInitiativeRoll(o['roll']);
  if (problem !== null) return problem;
  return { type: 'ship-destruction-save', ship: o['ship'], roll: o['roll'] as number };
}

export function parseShipPower(data: unknown): ShipPower | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'ship-power') return 'не кубик живлення';
  if (typeof o['ship'] !== 'string' || o['ship'] === '') return 'не вказано корабля';
  if (typeof o['from'] !== 'string' || typeof o['to'] !== 'string') return 'звідки й куди — назви сховищ';
  return { type: 'ship-power', ship: o['ship'], from: o['from'], to: o['to'] };
}

/**
 * The ship's initiative from the fight on the table: "Every PC on a ship rolls initiative
 * normally, and the lowest initiative on each ship sets the initiative for that ship."
 * Null until every crew member has rolled — the lowest is not known before that.
 */
export function shipInitiative(crew: string[], combat: CombatState | null): { value: number; by: string } | null {
  if (combat === null || crew.length === 0) return null;
  let lowest: { value: number; by: string } | null = null;
  for (const slug of crew) {
    const fighter = combat.order.find((f) => f.kind === 'character' && f.character === slug);
    const value = fighter === undefined ? null : initiativeOf(fighter);
    if (value === null) return null;
    if (lowest === null || value < lowest.value) lowest = { value, by: slug };
  }
  return lowest;
}

/**
 * A handout (F-071): a letter, a note, a clue the GM gives to some players or to all. A
 * line of the log like any other — so it outlives a restart and a closed session.
 */
export interface Handout {
  id: string;
  at: number;
  author: Author;
  type: 'handout.sent';
  title: string;
  text: string;
  /**
   * A printout, not a letter (F-163): shown in the same monospace it was written in, so
   * a journal's columns still line up on a phone.
   */
  mono?: boolean;
  /**
   * A picture of the owner's story folder, by its path there (F-163). The bytes are not
   * in the log: the phone asks for them by this handout's id, which only its recipients
   * were told.
   */
  picture?: string;
  /** Who gets it, by slug. Empty — everyone at the table. */
  to: string[];
  /**
   * Which evening it was handed out on (F-170): the number of the log file it was read
   * from. Never written to disk — the file the line lives in already says it, and a
   * number stored twice is a number that can disagree with itself (ADR 0003).
   */
  session?: number;
  /** For the GM's screen (F-105): taken back from everyone. Never written to the log. */
  withdrawn?: boolean;
  /** For the GM's screen (F-105): taken back from these players. Never written to the log. */
  hiddenFrom?: string[];
}

/** GM → server: send a handout. */
export interface HandoutSend {
  type: 'handout-send';
  title: string;
  text: string;
  mono?: boolean;
  picture?: string;
  to: string[];
}

/** GM → server: take a handout back (F-105) — from these players, or from everyone. */
export interface HandoutWithdraw {
  type: 'handout-withdraw';
  handout: string;
  /** Empty — from everyone. */
  from: string[];
}

export function parseHandoutWithdraw(data: unknown): HandoutWithdraw | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'handout-withdraw') return 'не відкликання роздатки';
  if (typeof o['handout'] !== 'string' || o['handout'] === '' || o['handout'].length > 100) return 'яку роздатку відкликати?';
  const from = o['from'] ?? [];
  if (!Array.isArray(from) || from.some((x) => typeof x !== 'string') || from.length > 20) return 'у кого відкликати — список імен';
  return { type: 'handout-withdraw', handout: o['handout'], from: from as string[] };
}

/**
 * A handout taken back (F-105): a line of its own, so the one that went out stays in the
 * log as it was (ADR 0002). Empty `from` — from everyone.
 */
export interface HandoutWithdrawn {
  id: string;
  at: number;
  author: Author;
  type: 'handout.withdrawn';
  handout: string;
  from: string[];
}

/** A handout line in the log: one sent, or one taken back. */
/**
 * A message at the table (F-187). People sit next to each other, so a chat here is not
 * for convenience — it is for SECRETS: telling the GM you are quietly going through
 * somebody's pockets, agreeing something between two players without the rest hearing,
 * getting from the GM what only your character sees. Until now the only such channel was
 * handouts (F-071), and they go one way: GM to players.
 *
 * A conversation IS its set of members. Sandra with Alister is one; Sandra with Krinzh-Dor
 * and Anam is another; they do not meet and know nothing of each other. Nothing else is
 * stored — no conversation objects, no names, no "created at": the set of members is the
 * identity, so there is nothing to keep in step with anything (ADR 0003).
 *
 * The GM is a member only when they are in the conversation. By default they are not in
 * one between players — the owner's question is open, and the quiet default is the one
 * where a secret is really a secret.
 */
export interface ChatMessage {
  type: 'chat.message';
  id: string;
  at: number;
  author: Author;
  /**
   * Everyone in this conversation: character slugs, plus `gm` for the GM. Always sorted,
   * so the same people are always the same conversation.
   */
  members: string[];
  text: string;
}

export type ChatLine = ChatMessage;

/** The GM's place in a conversation's member list: they have no character slug. */
export const CHAT_GM = 'gm';
export const CHAT_TEXT_MAX = 2000;
export const CHAT_MEMBERS_MAX = 12;

/** Player or GM → server: a message to these people (F-187). */
export interface ChatSend {
  type: 'chat-send';
  members: string[];
  text: string;
}

export function parseChatSend(data: unknown): ChatSend | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'chat-send') return 'не повідомлення чату';
  const text = typeof o['text'] === 'string' ? o['text'].trim() : '';
  if (text === '' || text.length > CHAT_TEXT_MAX) return `текст повідомлення — від 1 до ${CHAT_TEXT_MAX} знаків`;
  const members = o['members'] ?? [];
  if (!Array.isArray(members) || !members.every((x) => typeof x === 'string' && x.trim() !== '')) {
    return 'учасники — список персонажів';
  }
  const unique = [...new Set((members as string[]).map((m) => m.trim()))].sort();
  // Two is the smallest conversation there is: writing to yourself is a note, not a chat.
  if (unique.length < 2) return 'у розмові мусить бути щонайменше двоє';
  if (unique.length > CHAT_MEMBERS_MAX) return `у розмові щонайбільше ${CHAT_MEMBERS_MAX} учасників`;
  return { type: 'chat-send', members: unique, text };
}

/** Who this viewer is in a conversation's member list (F-187). */
export function chatSelf(role: 'gm' | 'player', character?: string): string | null {
  if (role === 'gm') return CHAT_GM;
  return character === undefined || character === '' ? null : character;
}

/**
 * The messages this screen may read (F-187): the ones from conversations it is in, and
 * nothing else. The server filters with this before anything leaves it — a message
 * somebody else's phone is not supposed to have must not be in its JSON at all, the same
 * rule the enemies' numbers follow (F-055).
 */
export function chatFor(lines: ChatLine[], role: 'gm' | 'player', character?: string): ChatMessage[] {
  const self = chatSelf(role, character);
  if (self === null) return [];
  return lines.filter((line) => line.members.includes(self));
}

/** One conversation: who is in it, and what was said, oldest first. */
export interface ChatThread {
  /** The member list as one string, for keys and lookups. Never stored. */
  key: string;
  members: string[];
  messages: ChatMessage[];
}

export const chatKey = (members: string[]): string => [...new Set(members)].sort().join('\u0000');

/** Messages grouped into conversations, the one spoken in last on top (F-187). */
export function chatThreads(messages: ChatMessage[]): ChatThread[] {
  const threads = new Map<string, ChatThread>();
  for (const message of messages) {
    const key = chatKey(message.members);
    const thread = threads.get(key);
    if (thread === undefined) threads.set(key, { key, members: [...message.members].sort(), messages: [message] });
    else thread.messages.push(message);
  }
  return [...threads.values()].sort((a, b) => (b.messages.at(-1)?.at ?? 0) - (a.messages.at(-1)?.at ?? 0));
}

/** Server → one screen: every message it may read (F-187). Replaces, never appends. */
export interface ChatMessagesMessage {
  type: 'chat';
  messages: ChatMessage[];
}

export type HandoutLine = Handout | HandoutWithdrawn;

/**
 * Server → every screen, after a rest (F-113): one line per character of what came back,
 * or that nothing needed to. Not a log line — the log keeps the changes themselves.
 */
export interface RestedMessage {
  type: 'rested';
  kind: 'short' | 'long';
  lines: Record<string, string>;
}

/** Server → one screen: the handouts this screen may read, oldest first. Replaces, never appends. */
export interface HandoutsMessage {
  type: 'handouts';
  handouts: Handout[];
}

export const HANDOUT_TITLE_MAX = 80;
export const HANDOUT_TEXT_MAX = 4000;

export function parseHandoutSend(data: unknown): HandoutSend | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'handout-send') return 'не роздатка';
  const title = typeof o['title'] === 'string' ? o['title'].trim() : '';
  const text = typeof o['text'] === 'string' ? o['text'].trim() : '';
  // A picture handout (F-163) carries no text of its own; a written one still must.
  const picture = typeof o['picture'] === 'string' ? o['picture'].trim() : '';
  if (title === '' || title.length > HANDOUT_TITLE_MAX) return `назва роздатки — від 1 до ${HANDOUT_TITLE_MAX} знаків`;
  if (picture.length > 400) return 'надто довгий шлях до картинки';
  if (picture === '' && text === '') return `текст роздатки — від 1 до ${HANDOUT_TEXT_MAX} знаків`;
  if (text.length > HANDOUT_TEXT_MAX) return `текст роздатки — від 1 до ${HANDOUT_TEXT_MAX} знаків`;
  const to = o['to'] ?? [];
  if (!Array.isArray(to) || to.length > 12 || !to.every((x) => typeof x === 'string' && x !== '')) return 'кому — список персонажів';
  return {
    type: 'handout-send', title, text, to: [...new Set(to as string[])],
    ...(o['mono'] === true ? { mono: true } : {}),
    ...(picture === '' ? {} : { picture }),
  };
}

/**
 * The handouts one screen may read: the GM all of them; a player those for everyone and
 * those addressed to them. Filtered on the server — what a phone is not meant to read
 * never reaches it.
 */
export function handoutsFor(lines: HandoutLine[], role: 'gm' | 'player', character?: string): Handout[] {
  // Taken back (F-105): from everyone, or from some — the GM still sees the handout, marked.
  const all: Handout[] = [];
  const byId = new Map<string, Handout>();
  for (const line of lines) {
    if (line.type === 'handout.sent') {
      const h: Handout = { ...line };
      all.push(h);
      byId.set(h.id, h);
    } else {
      const h = byId.get(line.handout);
      if (h === undefined) continue;
      if (line.from.length === 0) h.withdrawn = true;
      else h.hiddenFrom = [...new Set([...(h.hiddenFrom ?? []), ...line.from])];
    }
  }
  if (role === 'gm') return all;
  return all.filter((h) =>
    h.withdrawn !== true
    && (character === undefined || !(h.hiddenFrom ?? []).includes(character))
    && (h.to.length === 0 || (character !== undefined && h.to.includes(character))));
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene NPCs (F-085). The merchant the party is talking to right now: his attitude,
// what he wants, and the modifiers the table has earned in this conversation.
//
// Deliberately NOT a database of NPCs and not a generator: a scene's list of people,
// which goes away when the scene does. The modifiers are shown, never applied: whether
// a bonus for the cigarette you offered counts is the GM's call, and WHO is talking is
// not something the app can know (ADR 0007 is the same idea for dice).
// ─────────────────────────────────────────────────────────────────────────────

/** The three attitudes the books use, in the order they are written there. */
export const NPC_ATTITUDES = ['friendly', 'indifferent', 'hostile'] as const;
export type NpcAttitude = (typeof NPC_ATTITUDES)[number];

export const ATTITUDE_TEXT: Record<NpcAttitude, string> = {
  friendly: 'прихильний',
  indifferent: 'байдужий',
  hostile: 'ворожий',
};

/** Where the book says this: the social interaction section of the rules chapter. */
export const ATTITUDE_RULE = { key: 'phb-adventuring', anchor: 'social-interaction' };

/**
 * The key the book's own sentence about attitude travels under, among the term briefs
 * (F-051). Not a term, so it gets a key of its own that no term can collide with.
 */
export const ATTITUDE_BRIEF_KEY = 'rule.attitude';

/**
 * Where the book answers "can I help with this check?" (F-173): the Working Together
 * section of the ability scores chapter. A player at the table asks this out loud, so
 * the sheet points at the rule instead of paraphrasing it.
 */
export const HELP_RULE = { key: 'phb-using-ability-scores', anchor: 'working-together' };

/** The key the book's own sentence about helping travels under, like the attitude one. */
export const HELP_BRIEF_KEY = 'rule.help';

/** Every check a modifier may touch: any check at all, one skill, or one ability. */
export const NPC_MODIFIER_TARGETS: string[] = [
  'all',
  ...SKILL_NAMES.map((k) => `skill:${k}`),
  ...ABILITY_NAMES.map((a) => `ability:${a}`),
];

export const MAX_NPC_MODIFIERS = 10;
export const MAX_SCENE_NPCS = 12;
export const NPC_NAME_MAX = 60;
export const NPC_WANTS_MAX = 160;

/**
 * A modifier on checks made in conversation with this NPC (F-085): "the cigarette you
 * gave him: +1 Persuasion". It is the GM's note with a number, not an effect: nothing
 * on anyone's sheet moves, because the app cannot know who is doing the talking.
 */
export interface NpcModifier {
  id: string;
  /** Where it came from, in the GM's own words: a cigarette, a bribe, a favour. */
  source: string;
  /** 'all', `skill:<Skill>` or `ability:<Ability>`. */
  target: string;
  bonus?: number;
  mode?: 'advantage' | 'disadvantage';
  /**
   * Put on by a player using a thing on this NPC (F-106): who, and what was used up. Such
   * a modifier may come without a number — what a cigarette is worth is the GM's call.
   */
  by?: string;
  item?: string;
}

/** One NPC of the scene as the log keeps him and the GM's screen shows him. */
export interface NpcRecord {
  id: string;
  name: string;
  attitude: NpcAttitude;
  /** One phrase: what he wants. May be empty — not every passer-by wants something. */
  wants: string;
  modifiers: NpcModifier[];
  /** Players see he is in the scene only once the GM says so. */
  shown: boolean;
}

/**
 * An NPC as a screen gets him. `gm` is the GM's half — attitude, what he wants, the
 * modifiers — and a player's screen gets the object without it, exactly as an enemy's
 * numbers travel in `enemy` and never reach a phone (F-055).
 */
export interface SceneNpc {
  id: string;
  name: string;
  gm?: Omit<NpcRecord, 'id' | 'name'>;
  /** What players used on him (F-106): seen across the table, so every phone gets it. */
  uses?: { id: string; item: string; by: string }[];
}

/** Server → everyone: who is in the scene. A player gets only those the GM showed. */
export interface NpcsMessage {
  type: 'npcs';
  npcs: SceneNpc[];
}

/**
 * How a line of the scene's trace is taken back (F-090, F-086). Everything needed is
 * already in the log, because every line carries both sides of its change (ADR 0002).
 */
export type SceneUndo =
  /** He was changed, or he left: put that version back. */
  | { kind: 'set'; npc: NpcRecord }
  /** He had just arrived: send him away again. */
  | { kind: 'remove'; npc: string }
  /** The scene was cleared: bring everyone back as they were. */
  | { kind: 'restore'; npcs: NpcRecord[] }
  /** The weather was switched: turn the previous one back on (null — none). */
  | { kind: 'weather'; weather: string | null };

/**
 * One line for the GM's feed: what changed in the scene — an NPC (F-085) or the weather
 * (F-086) — when, and how to take it back.
 */
export interface SceneNote {
  at: number;
  text: string;
  /** Absent when there is nothing to put back (an empty scene cleared). */
  undo?: SceneUndo;
}

/** How many lines of the scene's trace travel to the GM's screen (F-090). */
export const NPC_NOTES_KEPT = 20;

/** Server → GM: the scene's trace, oldest first. Rebuilt from the log. */
export interface SceneNotesMessage {
  type: 'scene-notes';
  notes: SceneNote[];
}

/**
 * GM → server: add an NPC to the scene, or write one over. `base` is the record the
 * screen was looking at when the GM touched it (F-090, the same idea as `base` on a
 * character's intent in F-045): with it the server applies only what THIS screen
 * changed, so a second GM page editing another field of the same person loses nothing.
 * Without it the record is written over whole — which is what an undo wants.
 */
export interface NpcSet {
  type: 'npc-set';
  npc: NpcRecord;
  base?: NpcRecord;
}

/**
 * Two screens, one NPC (F-090): what this screen changed, applied to what is true now.
 * Fields it did not touch keep the value they have now; modifiers merge by id, so one
 * screen adding a cigarette and the other turning the merchant friendly both take.
 */
export function rebaseNpc(current: NpcRecord, base: NpcRecord, next: NpcRecord): NpcRecord {
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const field = <K extends 'name' | 'attitude' | 'wants' | 'shown'>(key: K): NpcRecord[K] =>
    (same(base[key], next[key]) ? current[key] : next[key]);
  const merged = new Map(current.modifiers.map((m) => [m.id, m]));
  const wasThere = new Map(base.modifiers.map((m) => [m.id, m]));
  const nowHere = new Map(next.modifiers.map((m) => [m.id, m]));
  for (const [id, m] of nowHere) {
    const before = wasThere.get(id);
    if (before === undefined || !same(before, m)) merged.set(id, m);
  }
  for (const id of wasThere.keys()) if (!nowHere.has(id)) merged.delete(id);
  return {
    id: current.id,
    name: field('name'),
    attitude: field('attitude'),
    wants: field('wants'),
    shown: field('shown'),
    modifiers: [...merged.values()],
  };
}

/** GM → server: this NPC leaves the scene. */
export interface NpcRemove {
  type: 'npc-remove';
  npc: string;
}

/** GM → server: the scene is over — everyone out. */
export interface NpcsClear {
  type: 'npcs-clear';
}

/** A modifier in the words the screen shows: source, what it touches, what it gives. */
export function npcModifierText(m: NpcModifier, skill: (english: string) => string = (x) => x): string {
  const what = m.target === 'all' ? 'будь-яка перевірка' : effectTargetText(m.target, skill);
  if (m.bonus === undefined && m.mode === undefined) return `${m.source}: ${what} — число вирішує майстер`;
  const value = m.bonus !== undefined ? `${m.bonus > 0 ? '+' : ''}${m.bonus}` : m.mode === 'advantage' ? 'перевага' : 'недолік';
  return `${m.source}: ${what} ${value}`;
}

/** What is wrong with an NPC, in words — or the NPC itself, cleaned up. */
export function checkNpc(value: unknown): NpcRecord | string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'НПС — обʼєкт';
  const o = value as Record<string, unknown>;
  const id = o['id'];
  if (typeof id !== 'string' || id.trim() === '' || id.length > 40) return 'у НПС немає власного id';
  const name = o['name'];
  if (typeof name !== 'string' || name.trim() === '' || name.length > NPC_NAME_MAX) return `імʼя НПС — від 1 до ${NPC_NAME_MAX} знаків`;
  const attitude = o['attitude'];
  if (typeof attitude !== 'string' || !NPC_ATTITUDES.includes(attitude as NpcAttitude)) return 'ставлення — ворожий, байдужий або прихильний';
  const wants = o['wants'] ?? '';
  if (typeof wants !== 'string' || wants.length > NPC_WANTS_MAX) return `чого хоче — не більше ${NPC_WANTS_MAX} знаків`;
  const shown = o['shown'];
  if (typeof shown !== 'boolean') return 'видно гравцям — так або ні';
  const raw = o['modifiers'] ?? [];
  if (!Array.isArray(raw)) return 'модифікатори — список';
  if (raw.length > MAX_NPC_MODIFIERS) return `модифікаторів не більше ${MAX_NPC_MODIFIERS}`;
  const ids = new Set<string>();
  const modifiers: NpcModifier[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return 'модифікатор — обʼєкт';
    const m = item as Record<string, unknown>;
    if (typeof m['id'] !== 'string' || m['id'] === '' || m['id'].length > 40 || ids.has(m['id'])) return 'у модифікатора немає власного id';
    ids.add(m['id']);
    if (typeof m['source'] !== 'string' || m['source'].trim() === '' || m['source'].length > 60) return 'звідки модифікатор — від 1 до 60 знаків';
    if (typeof m['target'] !== 'string' || !NPC_MODIFIER_TARGETS.includes(m['target'])) return 'на що діє модифікатор — не зрозуміло';
    const bonus = m['bonus'];
    const mode = m['mode'];
    const by = m['by'];
    const thing = m['item'];
    if (by !== undefined && (typeof by !== 'string' || by === '' || by.length > 60)) return 'хто поклав модифікатор — імʼя персонажа';
    if (thing !== undefined && (typeof thing !== 'string' || thing === '' || thing.length > 120)) return 'яку річ використано — від 1 до 120 знаків';
    // A player's thing comes without a number: the GM sets it (F-106).
    if (bonus === undefined && mode === undefined && by === undefined) return 'модифікатор мусить дати число або перевагу/недолік';
    if (bonus !== undefined && (typeof bonus !== 'number' || !Number.isInteger(bonus) || bonus === 0 || Math.abs(bonus) > 20)) {
      return 'модифікатор — ціле число від −20 до 20, не нуль';
    }
    if (mode !== undefined && mode !== 'advantage' && mode !== 'disadvantage') return 'перевага чи недолік — одне з двох';
    modifiers.push({
      id: m['id'], source: (m['source'] as string).trim(), target: m['target'] as string,
      ...(bonus === undefined ? {} : { bonus: bonus as number }),
      ...(mode === undefined ? {} : { mode: mode as 'advantage' | 'disadvantage' }),
      ...(by === undefined ? {} : { by: by as string }),
      ...(thing === undefined ? {} : { item: thing as string }),
    });
  }
  return {
    id: id.trim(), name: name.trim(), attitude: attitude as NpcAttitude,
    wants: (wants as string).trim(), modifiers, shown,
  };
}

export function parseNpcSet(data: unknown): NpcSet | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'npc-set') return 'не НПС';
  const npc = checkNpc(o['npc']);
  if (typeof npc === 'string') return npc;
  if (o['base'] === undefined) return { type: 'npc-set', npc };
  const base = checkNpc(o['base']);
  if (typeof base === 'string') return `те, що бачив екран: ${base}`;
  if (base.id !== npc.id) return 'база — про іншого НПС';
  return { type: 'npc-set', npc, base };
}

export function parseNpcRemove(data: unknown): NpcRemove | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'npc-remove') return 'не прибирання НПС';
  const npc = o['npc'];
  if (typeof npc !== 'string' || npc === '') return 'не вказано НПС';
  return { type: 'npc-remove', npc };
}

/**
 * What each screen may see (F-085): the GM everything, a player only the NPCs the GM
 * has shown — and of those, the name alone. Attitude, what he wants and the modifiers
 * are what the table is there to find out.
 */
export function npcsFor(list: NpcRecord[], role: 'gm' | 'player'): SceneNpc[] {
  if (role === 'gm') {
    return list.map(({ id, name, ...gm }) => ({ id, name, gm }));
  }
  return list.filter((npc) => npc.shown).map(({ id, name, modifiers }) => {
    const uses = modifiers.flatMap((m) => (m.by !== undefined && m.item !== undefined ? [{ id: m.id, item: m.item, by: m.by }] : []));
    return uses.length === 0 ? { id, name } : { id, name, uses };
  });
}

/** Player → server: use one of my things on this NPC (F-106). */
export interface NpcUse {
  type: 'npc-use';
  npc: string;
  character: string;
  item: string;
}

/** GM → server: take back what a player used on an NPC; the thing comes back (F-106). */
export interface NpcUseUndo {
  type: 'npc-use-undo';
  npc: string;
  modifier: string;
}

export function parseNpcUse(data: unknown): NpcUse | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'npc-use') return 'не предмет на НПС';
  for (const k of ['npc', 'character', 'item'] as const) {
    if (typeof o[k] !== 'string' || o[k] === '' || (o[k] as string).length > 120) return 'на кого й що використати?';
  }
  return { type: 'npc-use', npc: o['npc'] as string, character: o['character'] as string, item: (o['item'] as string).trim() };
}

export function parseNpcUseUndo(data: unknown): NpcUseUndo | string {
  if (typeof data !== 'object' || data === null) return 'повідомлення не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'npc-use-undo') return 'не скасування';
  if (typeof o['npc'] !== 'string' || typeof o['modifier'] !== 'string' || o['npc'] === '' || o['modifier'] === '') return 'що скасувати?';
  return { type: 'npc-use-undo', npc: o['npc'], modifier: o['modifier'] };
}

/**
 * The trace one change leaves in the GM's feed. `before` is null when the NPC has just
 * come into the scene, `after` is null when he has left. Several changes at once make
 * one line, because that is how the GM pressed them: one save, one line.
 */
export function npcNoteText(
  before: NpcRecord | null,
  after: NpcRecord | null,
  skill: (english: string) => string = (x) => x,
): string {
  if (after === null && before === null) return 'сцена скінчилась — НПС прибрано';
  if (after === null) return `${before?.name ?? 'НПС'} пішов зі сцени`;
  if (before === null) {
    const wants = after.wants === '' ? '' : ` · хоче: ${after.wants}`;
    return `${after.name} у сцені · ${ATTITUDE_TEXT[after.attitude]}${wants}`;
  }
  const parts: string[] = [];
  if (before.name !== after.name) parts.push(`тепер ${after.name}`);
  if (before.attitude !== after.attitude) parts.push(`${ATTITUDE_TEXT[before.attitude]} → ${ATTITUDE_TEXT[after.attitude]}`);
  if (before.wants !== after.wants) parts.push(after.wants === '' ? 'уже нічого не хоче' : `хоче: ${after.wants}`);
  if (before.shown !== after.shown) parts.push(after.shown ? 'гравці його бачать' : 'прихований від гравців');
  const had = new Map(before.modifiers.map((m) => [m.id, m]));
  const has = new Set(after.modifiers.map((m) => m.id));
  for (const m of after.modifiers) {
    const old = had.get(m.id);
    if (old === undefined) parts.push(`+ ${npcModifierText(m, skill)}`);
    // The same modifier, written over: say what it says now, not "nothing changed".
    else if (JSON.stringify(old) !== JSON.stringify(m)) parts.push(`тепер ${npcModifierText(m, skill)}`);
  }
  for (const m of before.modifiers) if (!has.has(m.id)) parts.push(`− ${m.source}`);
  return `${after.name}: ${parts.length === 0 ? 'без змін' : parts.join(' · ')}`;
}

/** A line of the log about the scene's NPCs (F-085). Decisions only, as everywhere. */
export interface NpcEvent {
  id: string;
  at: number;
  author: Author;
  type: 'npc.set' | 'npc.removed' | 'npc.scene-cleared';
  /** npc.set: the NPC as he is now. */
  npc?: NpcRecord;
  /** npc.set: as he was, when he was already in the scene — the pair that undoes free. */
  was?: NpcRecord;
  /** npc.removed: who left, and what he looked like. */
  npcId?: string;
  /** npc.scene-cleared: everyone who was in the scene. */
  cleared?: NpcRecord[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Weather as an effect of the scene (F-086). Everything else the app puts on people is
// personal: a stimulant on one character, a sight on one weapon. Weather is on everyone
// at once, and it is the GM who turns it.
//
// The weathers themselves are the owner's home rules, so they live in a plain file he
// edits by hand — state/scene/weather.json — exactly like the glossary and the homebrew
// items. The app only switches between what the file says and counts what it can count.
// ─────────────────────────────────────────────────────────────────────────────

/** What one weather does to a roll. No duration: it lasts while that weather is on. */
export interface SceneEffectSpec {
  target: string;
  bonus?: number;
  mode?: 'advantage' | 'disadvantage';
}

/** One weather, or the planet's standing rule, as the owner's file states it. */
export interface WeatherDef {
  key: string;
  name: string;
  /** The owner's own line about it — shown on every screen, counted by nobody. */
  note: string;
  effects: SceneEffectSpec[];
}

/** The file: the planet, its standing rule, and the weathers to switch between. */
export interface WeatherFile {
  planet: string;
  always: WeatherDef | null;
  weathers: WeatherDef[];
  /**
   * When the weather switches, in the owner's own words (F-072). The app shows this on
   * the GM's screen and never interprets it: the dice are the owner's home rule, and a
   * rule written in a file is read by the person at the table, not parsed by us.
   */
  switching: { note: string } | null;
}

/** What every screen gets: what is on now, what can be turned on, what is wrong. */
export interface WeatherNow {
  planet: string;
  /** Null — no weather is on. */
  now: WeatherDef | null;
  always: WeatherDef | null;
  choices: WeatherDef[];
  /** What is wrong with the owner's file, in words. Empty when it is fine. */
  problems: string[];
  /** When it switches, in the owner's words — the GM reads it, the app does not (F-072). */
  switching?: { note: string } | null;
  /** A switch the dice have already decided, waiting for its round (F-072). */
  queued?: { weather: WeatherDef; round: number } | null;
}

export interface WeatherMessage {
  type: 'weather';
  /** Null while the scene has no weather at all — no file, nothing to switch. */
  weather: WeatherNow | null;
}

/** GM → server: turn this weather on, or null for none. */
export interface WeatherSet {
  type: 'weather-set';
  weather: string | null;
}

export const MAX_WEATHERS = 12;
export const WEATHER_NAME_MAX = 40;
export const WEATHER_NOTE_MAX = 600;

/** One weather of the file, checked — or what is wrong with it, in words. */
export function checkWeather(raw: unknown): WeatherDef | string {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'погода — обʼєкт';
  const o = raw as Record<string, unknown>;
  const key = o['key'];
  if (typeof key !== 'string' || !/^[a-z0-9-]{1,40}$/.test(key)) return 'ключ погоди — латиниця, цифри й дефіси, до 40 знаків';
  const name = o['name'];
  if (typeof name !== 'string' || name.trim() === '' || name.length > WEATHER_NAME_MAX) return `назва погоди — від 1 до ${WEATHER_NAME_MAX} знаків`;
  const note = o['note'] ?? '';
  if (typeof note !== 'string' || note.length > WEATHER_NOTE_MAX) return `опис погоди — не більше ${WEATHER_NOTE_MAX} знаків`;
  const raws = o['effects'] ?? [];
  if (!Array.isArray(raws)) return 'ефекти погоди — список';
  if (raws.length > MAX_EFFECTS) return `ефектів у погоди не більше ${MAX_EFFECTS}`;
  const effects: SceneEffectSpec[] = [];
  for (const item of raws) {
    if (typeof item !== 'object' || item === null) return 'ефект погоди — обʼєкт';
    const e = item as Record<string, unknown>;
    // Scene effects use the same targets as personal ones, minus a named weapon: the
    // weather does not know whose rifle is whose.
    if (typeof e['target'] !== 'string' || !EFFECT_TARGETS.includes(e['target'])) return 'на що діє погода — не зрозуміло';
    const bonus = e['bonus'];
    const mode = e['mode'];
    if (bonus === undefined && mode === undefined) return 'ефект погоди мусить дати число або перевагу/недолік';
    if (bonus !== undefined && (typeof bonus !== 'number' || !Number.isInteger(bonus) || bonus === 0 || Math.abs(bonus) > 20)) {
      return 'ефект погоди — ціле число від −20 до 20, не нуль';
    }
    if (mode !== undefined && mode !== 'advantage' && mode !== 'disadvantage') return 'перевага чи недолік — одне з двох';
    effects.push({
      target: e['target'],
      ...(bonus === undefined ? {} : { bonus: bonus as number }),
      ...(mode === undefined ? {} : { mode: mode as 'advantage' | 'disadvantage' }),
    });
  }
  return { key, name: name.trim(), note: (note as string).trim(), effects };
}

/** The whole file, checked. A broken file must never stop a session — it just gives nothing. */
export function checkWeatherFile(data: unknown): WeatherFile | string {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'файл погоди — обʼєкт';
  const o = data as Record<string, unknown>;
  const planet = o['planet'] ?? '';
  if (typeof planet !== 'string' || planet.length > WEATHER_NAME_MAX) return `планета — не більше ${WEATHER_NAME_MAX} знаків`;
  const list = o['weathers'] ?? [];
  if (!Array.isArray(list)) return 'у файлі погоди немає списку «weathers»';
  if (list.length > MAX_WEATHERS) return `погод не більше ${MAX_WEATHERS}`;
  const weathers: WeatherDef[] = [];
  const keys = new Set<string>();
  for (const raw of list) {
    const one = checkWeather(raw);
    if (typeof one === 'string') return one;
    if (keys.has(one.key)) return `дві погоди з ключем «${one.key}»`;
    keys.add(one.key);
    weathers.push(one);
  }
  let always: WeatherDef | null = null;
  if (o['always'] !== undefined && o['always'] !== null) {
    const one = checkWeather(o['always']);
    if (typeof one === 'string') return `постійне правило планети: ${one}`;
    always = one;
  }
  let switching: { note: string } | null = null;
  if (o['switching'] !== undefined && o['switching'] !== null) {
    const raw = o['switching'];
    if (typeof raw !== 'object' || Array.isArray(raw)) return 'правило перемикання — обʼєкт із «note»';
    const note = (raw as Record<string, unknown>)['note'] ?? '';
    if (typeof note !== 'string' || note.length > WEATHER_NOTE_MAX) {
      return `правило перемикання — не більше ${WEATHER_NOTE_MAX} знаків`;
    }
    switching = { note };
  }
  return { planet: (planet as string).trim(), always, weathers, switching };
}

/**
 * The effects a scene puts on everyone right now (F-086): the planet's standing rule
 * and the weather that is on. Computed, never stored — like every other number (ADR 0003).
 */
export function sceneEffects(weather: WeatherNow | null): HolotableEffect[] {
  if (weather === null) return [];
  const out: HolotableEffect[] = [];
  for (const [kind, def] of [['always', weather.always], ['now', weather.now]] as const) {
    if (def === null) continue;
    // The planet's rule and the weather are told apart in the id: the owner's file may
    // legally give them the same key, and two chips must still be two chips.
    def.effects.forEach((e, i) => {
      out.push({ id: `scene-${kind}-${def.key}-${i}`, source: def.name, until: 'manual', ...e });
    });
  }
  return out;
}

/** The weather in one line, for a screen that only shows it. */
export function weatherText(weather: WeatherNow | null): string {
  if (weather === null || weather.now === null) return 'погоди немає';
  return weather.planet === '' ? weather.now.name : `${weather.planet}: ${weather.now.name}`;
}

/**
 * The weather's line for the feed (F-086): what it was, what it is now. The names come
 * from the owner's file, so a weather he renamed reads by its new name at once.
 */
export function weatherNoteText(planet: string, from: WeatherDef | null, to: WeatherDef | null): string {
  const where = planet === '' ? 'Погода' : `Погода · ${planet}`;
  const was = from === null ? 'без погоди' : from.name;
  const now = to === null ? 'без погоди' : to.name;
  return `${where}: ${was} → ${now}`;
}

export function parseWeatherSet(data: unknown): WeatherSet | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'weather-set') return 'не погода';
  const weather = o['weather'];
  if (weather === null) return { type: 'weather-set', weather: null };
  if (typeof weather !== 'string' || weather === '' || weather.length > 40) return 'не вказано погоду';
  return { type: 'weather-set', weather };
}

/** A line of the log about the scene itself (F-086). */
export interface SceneEvent {
  id: string;
  at: number;
  author: Author;
  /**
   * `scene.weather` — a weather is on now; `scene.weather-queued` — the dice decided a
   * switch that happens at the start of `round`; `scene.weather-roll` — a die the GM
   * rolled that changed nothing, kept so the feed can say why nothing changed (F-072).
   */
  type: 'scene.weather' | 'scene.weather-queued' | 'scene.weather-roll';
  /** The weather turned on, null when it was turned off, and the one before it. */
  weather?: string | null;
  was?: string | null;
  /** The die the GM rolled at the table, when a roll is what brought this about. */
  roll?: { die: number; value: number };
  /** Which rule rolled it: a move between locations, or initiative 20 in a fight. */
  why?: WeatherWhy;
  /** The round a queued switch waits for, or the round a roll happened in. */
  round?: number;
  /** What came of it, in words, when the line needs words of its own. */
  note?: string;
}

/** Why the weather was rolled for (F-072). */
export type WeatherWhy = 'move' | 'check' | 'queue';

/** GM → server: a die rolled at the table for the weather. The app never rolls (ADR 0007). */
export interface WeatherRoll {
  type: 'weather-roll';
  why: WeatherWhy;
  value: number;
}

/** How many sides each of the owner's weather rules uses. */
export const WEATHER_DICE: Record<WeatherWhy, number> = { move: 4, check: 6, queue: 4 };

export function parseWeatherRoll(data: unknown): WeatherRoll | string {
  if (typeof data !== 'object' || data === null) return 'не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'weather-roll') return 'не кидок погоди';
  const why = o['why'];
  if (why !== 'move' && why !== 'check' && why !== 'queue') return 'незрозуміло, за яким правилом кидок';
  const die = WEATHER_DICE[why];
  const value = o['value'];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > die) {
    return `кидок d${die} — ціле число від 1 до ${die}`;
  }
  return { type: 'weather-roll', why, value };
}

/** The weather a d4 picks: the file's own order, as the owner wrote it. */
export function weatherByRoll(file: WeatherFile, value: number): WeatherDef | null {
  return file.weathers[value - 1] ?? null;
}

/** Whether the d6 at initiative 20 means a switch is coming: 1–2, by the owner's rule. */
export const weatherChanges = (d6: number): boolean => d6 <= 2;

/** The feed's line for a roll that changed nothing — so the table sees why. */
export function weatherRollText(planet: string, why: WeatherWhy, value: number, outcome: string): string {
  const where = planet === '' ? 'Погода' : `Погода · ${planet}`;
  const rule = why === 'move' ? 'перехід між локаціями' : why === 'check' ? 'ініціатива 20' : 'яка саме';
  return `${where}: ${rule}, d${WEATHER_DICE[why]}=${value} — ${outcome}`;
}

/** Whether this log line is about the scene itself. */
export function isSceneEvent(line: LogLine): line is SceneEvent {
  return line.type.startsWith('scene.');
}

/** Whether this log line is about the scene's NPCs. */
export function isNpcEvent(line: LogLine): line is NpcEvent {
  return line.type.startsWith('npc.');
}

/** Whether this log line is a handout: one sent, or one taken back (F-105). */
export function isHandout(line: LogLine): line is HandoutLine {
  return line.type === 'handout.sent' || line.type === 'handout.withdrawn';
}

/** Whether this log line is a message at the table (F-187). */
export function isChatLine(line: LogLine): line is ChatLine {
  return line.type === 'chat.message';
}

/** Whether this log line is about the fight. */
export function isCombatEvent(line: LogLine): line is CombatEvent {
  return line.type.startsWith('combat.');
}

/** Checks an initiative roll. Returns why it is no good, or null when it is fine. */
export function checkInitiativeRoll(roll: unknown): string | null {
  if (typeof roll !== 'number' || !Number.isInteger(roll) || roll < 1 || roll > INITIATIVE_DIE) {
    return `на d${INITIATIVE_DIE} випадає від 1 до ${INITIATIVE_DIE}`;
  }
  return null;
}

/** Parses a roll message. Returns the message, or why it was refused. */
export function parseCombatRoll(data: unknown): CombatRoll | string {
  if (typeof data !== 'object' || data === null) return 'кидок ініціативи не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'combat-roll') return 'не кидок ініціативи';
  const character = o['character'];
  if (typeof character !== 'string' || character === '') return 'не вказано персонажа';
  const problem = checkInitiativeRoll(o['roll']);
  if (problem !== null) return problem;
  const roll: CombatRoll = { type: 'combat-roll', character, roll: o['roll'] as number };
  if (o['said'] !== undefined) {
    const trouble = checkDeclaredTotal(o['said']);
    if (trouble !== null) return trouble;
    roll.said = o['said'] as number;
  }
  return roll;
}

/** Parses a turn message: forward, or back when someone pressed too early. */
export function parseCombatTurn(data: unknown): CombatTurn | string {
  if (typeof data !== 'object' || data === null) return 'хід не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'combat-turn') return 'не перехід ходу';
  const direction = o['direction'];
  if (direction !== 'next' && direction !== 'back') return 'хід рухається вперед або назад';
  return { type: 'combat-turn', direction };
}

/**
 * The number that counts for this fighter (ADR 0007): the one the person worked out,
 * and the app's own only when nobody worked it out by hand.
 */
export function initiativeOf(fighter: Fighter): number | null {
  const own = fighter.said ?? fighter.total;
  if (own === null) return null;
  // With a companion (F-039): "you act together on the lesser of the two results".
  const pet = fighter.companion === undefined ? null : (fighter.companion.said ?? fighter.companion.total);
  return pet === null ? own : Math.min(own, pet);
}

/**
 * The turn order. The higher total goes first; an equal total is settled by Dexterity
 * and then by name, so every screen and every restart put people in the same order
 * instead of leaving it to chance. Whoever has not rolled waits at the end of the list:
 * they are in the fight, but not in the rotation until their die is thrown.
 */
export function initiativeOrder(fighters: Fighter[]): Fighter[] {
  return [...fighters].sort((a, b) => {
    const left = initiativeOf(a);
    const right = initiativeOf(b);
    if ((left === null) !== (right === null)) return left === null ? 1 : -1;
    if (left !== null && right !== null && left !== right) return right - left;
    if (a.dexterity !== b.dexterity) return b.dexterity - a.dexterity;
    return a.name.localeCompare(b.name, 'uk');
  });
}

/** Fighters actually taking turns: the ones whose die has been thrown. */
export function rotation(combat: CombatState): Fighter[] {
  return combat.order.filter((f) => initiativeOf(f) !== null);
}

/**
 * An enemy with nothing left is passed over (F-096). It stays in the order — healed, it
 * acts again — but gets no turn. A party member at 0 hit points is not: their turn is
 * when the death save is rolled.
 */
export function skipsTurn(fighter: Fighter): boolean {
  return fighter.kind === 'enemy' && fighter.status === 'знешкоджений';
}

/**
 * The round in which this fighter's next turn starts: this round, if their place in the
 * order is still ahead; the next one, if it has passed or is now. Null when they are not
 * in the order — no initiative, no turn (F-074).
 */
export function nextTurnRound(combat: CombatState, id: string): number | null {
  const queue = rotation(combat);
  const mine = queue.findIndex((f) => f.id === id);
  if (mine === -1) return null;
  if (combat.turn === null) return combat.round;
  const now = queue.findIndex((f) => f.id === combat.turn);
  // Moved below the current turn after having had one: no second turn this round (F-218).
  if (mine > now && combat.turns !== undefined && actedThisRound(combat).has(id)) return combat.round + 1;
  return mine > now ? combat.round : combat.round + 1;
}

/**
 * Who has had a turn in this round (F-218), read from the trail of turns (F-183) — nothing new
 * is stored. A turn the GM stepped back from does not count: going back to someone takes back
 * every turn after theirs, so "next" gives those turns again.
 */
export function actedThisRound(combat: CombatState): Set<string> {
  const path: string[] = [];
  for (const t of combat.turns ?? []) {
    if (t.round !== combat.round) continue;
    const seen = path.indexOf(t.id);
    if (seen !== -1) path.length = seen;
    path.push(t.id);
  }
  return new Set(path);
}

/**
 * Where the turn goes next. Forward past the last fighter starts the next round; back
 * from the first fighter of round one goes nowhere, because nothing happened before it.
 * A fighter who has not rolled is skipped — the die decides when they join.
 */
export function nextTurn(
  combat: CombatState,
  direction: 'next' | 'back',
): { turn: string | null; round: number } {
  const queue = rotation(combat);
  const acting = queue.filter((f) => !skipsTurn(f));
  const first = acting[0];
  const last = acting[acting.length - 1];
  if (first === undefined || last === undefined) return { turn: combat.turn, round: combat.round };

  const at = queue.findIndex((f) => f.id === combat.turn);
  if (at === -1) return { turn: direction === 'next' ? first.id : last.id, round: combat.round };

  // Walk the order one place at a time, passing over a downed enemy (F-096); going past
  // the end starts the next round, going before the start goes back one.
  const step = direction === 'next' ? 1 : -1;
  // The order follows the sheets at once (F-209), so someone who has had their turn may now
  // stand below the current one: "next" passes them, they do not act twice in a round (F-218).
  // Only with the trail of turns; a state without it moves as it always did.
  const acted = direction === 'next' && combat.turns !== undefined ? actedThisRound(combat) : new Set<string>();
  for (let moved = 1; moved <= queue.length; moved += 1) {
    const place = at + step * moved;
    const wrapped = place >= queue.length || place < 0;
    if (wrapped && direction === 'back' && combat.round <= 1) return { turn: combat.turn, round: 1 };
    const fighter = queue[(place + queue.length) % queue.length] as Fighter;
    if (skipsTurn(fighter)) continue;
    if (!wrapped && acted.has(fighter.id)) continue;
    return { turn: fighter.id, round: combat.round + (wrapped ? step : 0) };
  }
  return { turn: combat.turn, round: combat.round };
}

// ─────────────────────────────────────────────────────────────────────────────
// Who counts (F-064, ADR 0007). The person rolls the die, adds their own modifiers
// and says the sum; the app works out its own number for comparison and shows the GM
// both. Per character, because at one table one player wants the arithmetic and
// another wants it left alone.
// ─────────────────────────────────────────────────────────────────────────────

/** Who adds the modifiers: the person at the table, or the app. */
export type WhoCounts = 'player' | 'app';

/**
 * What a character gets when nobody has said otherwise. The person counts: that is the
 * point of ADR 0007, and the switch exists for the exceptions, not for the rule.
 */
export const COUNTS_DEFAULT: WhoCounts = 'player';

/** Who counts for this character, with the default applied. */
export function whoCounts(counts: Record<string, WhoCounts>, character: string): WhoCounts {
  return counts[character] ?? COUNTS_DEFAULT;
}

/** GM → server: switch one character between counting themselves and the app counting. */
export interface CountsSet {
  type: 'counts-set';
  character: string;
  who: WhoCounts;
}

/** Server → everyone: who counts for whom. A character missing here uses the default. */
export interface CountsMessage {
  type: 'counts';
  counts: Record<string, WhoCounts>;
}

/** Parses the switch. Returns the message, or why it was refused. */
export function parseCountsSet(data: unknown): CountsSet | string {
  if (typeof data !== 'object' || data === null) return 'перемикач не обʼєкт';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'counts-set') return 'не перемикач «хто рахує»';
  const character = o['character'];
  if (typeof character !== 'string' || character === '') return 'не вказано персонажа';
  const who = o['who'];
  if (who !== 'player' && who !== 'app') return 'рахує або гравець, або застосунок';
  return { type: 'counts-set', character, who };
}

/**
 * Checks a sum a person worked out. Deliberately wide: the app is not the judge of
 * what is plausible at the table — a buff, a condition or advantage can put the number
 * anywhere, and the GM sees both numbers anyway. Only nonsense is refused.
 */
export function checkDeclaredTotal(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -99 || value > 999) {
    return 'сума мусить бути цілим числом';
  }
  return null;
}

/**
 * The mark a note starts with when the person's sum and the app's differ. The GM's feed
 * shows it; it is never called a mistake, because the app is quite capable of being the
 * one that is wrong — a stale sheet, a bonus it never heard of (ADR 0007).
 */
export const MISMATCH_MARK = '≠';

/** The note for a roll the person counted themselves. */
export function countedNote(what: string, roll: number, said: number, byApp: number): string {
  const head = `${what}: випало ${roll}, гравець каже ${said}`;
  return said === byApp ? `${head} (лист: ${byApp})` : `${MISMATCH_MARK} ${head}, лист каже ${byApp}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Choices written into the character's own file (F-135).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One value in the raw sw5e.com sheet, before and after (ADR 0001: the file keeps its
 * own format). `path` walks the JSON: ["species", "abilityScoreImprovement"].
 */
export interface RawChange {
  path: (string | number)[];
  from: unknown;
  to: unknown;
}

/**
 * A line of the log: a choice written into `state/characters/source-exports/<slug>.json`.
 * The log line goes first, the file second; the two hashes let a restart tell whether
 * the file got the write (it says `fileAfter`), lost it to a power cut (it still says
 * `fileBefore`), or was changed by hand since — and then it is left alone.
 */
export interface RawEvent {
  id: string;
  at: number;
  author: Author;
  type: 'character.raw';
  character: string;
  changes: RawChange[];
  /** What was chosen, as the GM reads it in the feed. */
  text: string;
  /** sha256 of the file's text before the write, and after it. */
  fileBefore: string;
  fileAfter: string;
  /** Id of the line this one takes back. */
  undoes?: string;
  /**
   * Which folder the file is in (F-140): a deployment sheet and a character share a slug.
   * Absent — a character's sheet, as every line before F-140 was.
   */
  file?: RawFileKind;
}

/** The folders the app writes choices into (F-135, F-139, F-140). */
export type RawFileKind = 'character' | 'companion' | 'ship' | 'deployment';

export function isRawEvent(line: LogLine): line is RawEvent {
  return line.type === 'character.raw';
}

/** A choice the GM makes for a character. Each kind writes the sw5e.com field it belongs in. */
export type RawChoice =
  /** The species' "+1 of your choice" (Mon Calamari: Intelligence or Wisdom). */
  | { kind: 'species-ability'; ability: string }
  /** One more level in a class, with every choice that level takes (F-136). */
  | LevelUpChoice
  /** A feat's "+1 of your choice" (F-138), kept in our own namespace of the sheet. */
  | { kind: 'feat-ability'; feat: string; ability: string }
  /** A companion's next level (F-139). */
  | CompanionLevelChoice
  /** The ship one tier up (F-140); `character` names the ship's slug. */
  | ShipTierChoice
  /** One rank more at a deployment (F-140); `character` names the crew member. */
  | DeploymentRankChoice;

/** The ship one tier up: the book's ability score increase comes with every tier. */
export interface ShipTierChoice {
  kind: 'ship-tier';
  improvement?: { abilities: Record<string, number> };
}

/** One rank more at a deployment, with the techniques and ventures it grants. */
export interface DeploymentRankChoice {
  kind: 'deployment-rank';
  deployment: string;
  techniques: string[];
  ventures: string[];
}

/** What the next tier gives, by the book, and the numbers it moves — the engine's (F-140). */
export interface ShipTierPlan {
  tier: number;
  features: string[];
  improvement: boolean;
  abilityScores: Record<string, number>;
  /** Numbers that change: hull, shields, AC, dice, slots — the engine before and after. */
  changes: { label: string; from: string; to: string }[];
  unsupported: string[];
}

/** What the next rank at a deployment asks for (F-140). */
export interface DeploymentRankPlan {
  deployment: string;
  rank: number;
  /** The rank's own features, by name. */
  features: string[];
  techniques: { count: number; options: string[] };
  ventures: { count: number; options: { name: string; prerequisite?: string }[] };
}

/** A companion's next level (F-139): written into its own file, our format. */
export interface CompanionLevelChoice {
  kind: 'companion-level';
  /** What the companion's hit die showed (ADR 0007), or its average. */
  hitPoints: number;
  improvement?: { abilities: Record<string, number> };
  companionClass?: string;
  trait?: string;
}

/** What a companion's next level asks for (F-139), from the book's companion table. */
export interface CompanionLevelPlan {
  /** The level it becomes. */
  level: number;
  /** override — the sheet's own level goes one up; owner — it follows its owner, only rolls are owed. */
  mode: 'override' | 'owner';
  ownerLevel: number;
  hitDie: { faces: number; average: number };
  /** What the table gives at that level, as the book names it. */
  features: string[];
  abilityScores: Record<string, number>;
  improvement: boolean;
  companionClass: boolean;
  trait: boolean;
  /** Traits the book lists for this kind of companion, as hints. */
  traitHints: string[];
  /** Choices of this level the app cannot make yet — the level then waits for a hand edit. */
  unsupported: string[];
}

/** The choices one level-up takes, as the GM's screen sends them (F-136). */
export interface LevelUpChoice {
  kind: 'level-up';
  classIndex: number;
  /** What the hit die showed — rolled by a person (ADR 0007) — or the book's average. */
  hitPoints: number;
  improvement?: { abilities: Record<string, number> } | { feat: string };
  archetype?: string;
  powers?: string[];
  maneuvers?: string[];
}

/** What a level-up asks for, as the server works it out for the GM's screen (F-136). */
export interface LevelUpPlan {
  gain: LevelGain;
  className: string;
  classIndex: number;
  abilityScores: Record<string, number>;
  improvement: boolean;
  feats: { name: string; prerequisite?: string }[];
  archetypes: string[] | null;
  powers: {
    kind: 'force' | 'tech';
    source: string;
    where: 'class' | 'archetype';
    count: number;
    maxLevel: number;
    options: { name: string; level: number; alignment: string }[];
  } | null;
  maneuvers: { count: number; options: { name: string; type: string }[] } | null;
}

/** GM → server: write this choice into the character's file. */
export interface RawChoiceMessage {
  type: 'raw-choice';
  character: string;
  choice: RawChoice;
}

/** GM → server: take a written choice back. */
export interface RawUndoMessage {
  type: 'raw-undo';
  event: string;
}

/** A line of the feed about a written choice; `undone` — a later line has taken it back. */
export interface RawNote {
  id: string;
  at: number;
  character: string;
  /** Whose file it is, as the table says it — a companion's name too (F-139). */
  name?: string;
  text: string;
  isUndo: boolean;
  undone: boolean;
}

/**
 * Server → GM (F-194): the files of characters and companions that cannot be read, each
 * with what is wrong in it. Those are out of the party until repaired; everybody else plays.
 */
export interface SheetProblemsMessage {
  type: 'sheet-problems';
  problems: string[];
}

/** Server → GM: the written choices, oldest first. Rebuilt from the log. */
export interface RawNotesMessage {
  type: 'raw-notes';
  notes: RawNote[];
}

const ABILITY_KEYS = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

export function parseRawChoice(data: unknown): RawChoiceMessage | string {
  if (typeof data !== 'object' || data === null) return 'не вибір';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'raw-choice') return 'не вибір';
  if (typeof o['character'] !== 'string' || o['character'] === '' || o['character'].length > 80) return 'не названо персонажа';
  const choice = o['choice'] as Record<string, unknown> | null;
  if (typeof choice !== 'object' || choice === null) return 'не сказано, що вибрано';
  if (choice['kind'] === 'species-ability') {
    if (typeof choice['ability'] !== 'string' || !ABILITY_KEYS.includes(choice['ability'])) return 'такої характеристики немає';
    return { type: 'raw-choice', character: o['character'], choice: { kind: 'species-ability', ability: choice['ability'] } };
  }
  if (choice['kind'] === 'companion-level') {
    const hp = choice['hitPoints'];
    if (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 1 || hp > 20) return 'ХП: ціле число з кубика';
    const out: CompanionLevelChoice = { kind: 'companion-level', hitPoints: hp };
    for (const key of ['companionClass', 'trait'] as const) {
      const v = choice[key];
      if (v === undefined) continue;
      if (typeof v !== 'string' || v.trim() === '' || v.length > 80) return 'назву не прочитати';
      out[key] = v.trim();
    }
    const imp = choice['improvement'] as Record<string, unknown> | undefined;
    if (imp !== undefined) {
      const raw = typeof imp === 'object' && imp !== null ? imp['abilities'] : undefined;
      if (typeof raw !== 'object' || raw === null) return 'приріст не прочитати';
      const abilities: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (!ABILITY_KEYS.includes(k) || typeof v !== 'number' || !Number.isInteger(v)) return 'приріст не прочитати';
        abilities[k] = v;
      }
      out.improvement = { abilities };
    }
    return { type: 'raw-choice', character: o['character'], choice: out };
  }
  if (choice['kind'] === 'ship-tier') {
    const imp = choice['improvement'] as Record<string, unknown> | undefined;
    if (imp === undefined) return { type: 'raw-choice', character: o['character'], choice: { kind: 'ship-tier' } };
    const raw = typeof imp === 'object' && imp !== null ? imp['abilities'] : undefined;
    if (typeof raw !== 'object' || raw === null) return 'приріст не прочитати';
    const abilities: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!ABILITY_KEYS.includes(k) || typeof v !== 'number' || !Number.isInteger(v)) return 'приріст не прочитати';
      abilities[k] = v;
    }
    return { type: 'raw-choice', character: o['character'], choice: { kind: 'ship-tier', improvement: { abilities } } };
  }
  if (choice['kind'] === 'deployment-rank') {
    const names = (v: unknown): string[] | null =>
      Array.isArray(v) && v.length <= 5 && v.every((n) => typeof n === 'string' && n !== '' && n.length <= 80) ? v as string[] : null;
    const techniques = names(choice['techniques']);
    const ventures = names(choice['ventures']);
    if (typeof choice['deployment'] !== 'string' || choice['deployment'] === '' || choice['deployment'].length > 40) return 'не названо посаду';
    if (techniques === null || ventures === null) return 'прийоми чи авантюри не прочитати';
    return { type: 'raw-choice', character: o['character'], choice: { kind: 'deployment-rank', deployment: choice['deployment'], techniques, ventures } };
  }
  if (choice['kind'] === 'feat-ability') {
    if (typeof choice['ability'] !== 'string' || !ABILITY_KEYS.includes(choice['ability'])) return 'такої характеристики немає';
    if (typeof choice['feat'] !== 'string' || choice['feat'] === '' || choice['feat'].length > 80) return 'не названо рису';
    return { type: 'raw-choice', character: o['character'], choice: { kind: 'feat-ability', feat: choice['feat'], ability: choice['ability'] } };
  }
  if (choice['kind'] === 'level-up') {
    const names = (v: unknown): string[] | null =>
      v === undefined ? [] : Array.isArray(v) && v.length <= 20 && v.every((n) => typeof n === 'string' && n.length > 0 && n.length <= 80) ? v as string[] : null;
    const index = choice['classIndex'];
    const hp = choice['hitPoints'];
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index > 20) return 'не названо клас';
    if (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 1 || hp > 20) return 'ХП: ціле число з кубика';
    const powers = names(choice['powers']);
    const maneuvers = names(choice['maneuvers']);
    if (powers === null || maneuvers === null) return 'список сил чи маневрів не прочитати';
    const out: LevelUpChoice = { kind: 'level-up', classIndex: index, hitPoints: hp };
    if (powers.length > 0) out.powers = powers;
    if (maneuvers.length > 0) out.maneuvers = maneuvers;
    const archetype = choice['archetype'];
    if (archetype !== undefined) {
      if (typeof archetype !== 'string' || archetype === '' || archetype.length > 80) return 'архетип не прочитати';
      out.archetype = archetype;
    }
    const imp = choice['improvement'] as Record<string, unknown> | undefined;
    if (imp !== undefined) {
      if (typeof imp !== 'object' || imp === null) return 'приріст не прочитати';
      if (typeof imp['feat'] === 'string' && imp['feat'] !== '' && imp['feat'].length <= 80) out.improvement = { feat: imp['feat'] };
      else if (typeof imp['abilities'] === 'object' && imp['abilities'] !== null) {
        const abilities: Record<string, number> = {};
        for (const [k, v] of Object.entries(imp['abilities'] as Record<string, unknown>)) {
          if (!ABILITY_KEYS.includes(k) || typeof v !== 'number' || !Number.isInteger(v)) return 'приріст не прочитати';
          abilities[k] = v;
        }
        out.improvement = { abilities };
      } else return 'приріст не прочитати';
    }
    return { type: 'raw-choice', character: o['character'], choice: out };
  }
  return 'такого вибору застосунок ще не вміє записувати';
}

export function parseRawUndo(data: unknown): RawUndoMessage | string {
  if (typeof data !== 'object' || data === null) return 'не відкат';
  const o = data as Record<string, unknown>;
  if (o['type'] !== 'raw-undo') return 'не відкат';
  if (typeof o['event'] !== 'string' || o['event'] === '' || o['event'].length > 80) return 'не названо, що відкотити';
  return { type: 'raw-undo', event: o['event'] };
}

// The level-up's check (F-136) lives here, not in the engine: the GM's screen greys the
// confirm button with it, and the server refuses with it — one list of words for both.
const LEVEL_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура',
  Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

/**
 * What is still not chosen, in the words the confirm button says — or wrong in what was.
 * Empty: the level-up can be written. The GM's screen and the server ask the same.
 */
export function levelUpMissing(plan: LevelUpPlan, choice: LevelUpChoice): string[] {
  const out: string[] = [];
  const faces = plan.gain.hitDie?.faces ?? 0;
  if (!Number.isInteger(choice.hitPoints) || choice.hitPoints < 1 || choice.hitPoints > faces) {
    out.push(`ХП: впиши, що випало на d${faces} (від 1 до ${faces}), або візьми середнє`);
  }
  if (plan.improvement) {
    const imp = choice.improvement;
    if (imp === undefined) out.push('приріст: дві характеристики по +1, одна +2 — або риса');
    else if ('feat' in imp) {
      if (!plan.feats.some((f) => f.name === imp.feat)) out.push(`риси «${imp.feat}» немає серед доступних`);
    } else {
      const entries = Object.entries(imp.abilities).filter(([, v]) => v !== 0);
      const sum = entries.reduce((s, [, v]) => s + v, 0);
      if (sum !== 2 || entries.some(([k, v]) => !(k in LEVEL_UK) || v < 1 || v > 2)) {
        out.push('приріст: рівно +2 разом — дві характеристики по +1 або одна +2');
      }
      for (const [k, v] of entries) {
        if ((plan.abilityScores[k] ?? 0) + v > 20) out.push(`${LEVEL_UK[k] ?? k} не може стати більшою за 20`);
      }
    }
  } else if (choice.improvement !== undefined) {
    out.push('цей рівень приросту не дає');
  }
  if (plan.archetypes !== null) {
    if (choice.archetype === undefined) out.push('архетип: вибери один');
    else if (!plan.archetypes.includes(choice.archetype)) out.push(`архетипу «${choice.archetype}» у класу немає`);
  } else if (choice.archetype !== undefined) {
    out.push('архетип на цьому рівні не вибирається');
  }
  const pick = (
    what: string,
    need: { count: number; options: { name: string }[] } | null,
    got: string[] | undefined,
  ): void => {
    const list = got ?? [];
    if (need === null) {
      if (list.length > 0) out.push(`${what}: цей рівень нових не дає`);
      return;
    }
    if (new Set(list).size !== list.length) out.push(`${what}: одне й те саме двічі`);
    const unknown = list.filter((n) => !need.options.some((o) => o.name === n));
    if (unknown.length > 0) out.push(`${what}: «${unknown.join('», «')}» — не з доступних`);
    if (list.length !== need.count) out.push(`${what}: вибери ${need.count}, вибрано ${list.length}`);
  };
  pick('сили', plan.powers, choice.powers);
  pick('маневри', plan.maneuvers, choice.maneuvers);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Leveling up at the table (F-137): the GM calls a level, each phone chooses, the GM
// confirms. The call and the drafts are log lines, so a restart in the middle loses
// nothing (ADR 0002); the level itself is written by F-135, one line per character.
// ─────────────────────────────────────────────────────────────────────────────

/** A line of the log about a level called at the table. */
export type LevelLine =
  | { id: string; at: number; author: Author; type: 'level.call'; characters: string[] }
  | { id: string; at: number; author: Author; type: 'level.draft'; character: string; choice: LevelUpChoice }
  | { id: string; at: number; author: Author; type: 'level.end'; reason: 'confirmed' | 'cancelled' };

export function isLevelLine(line: LogLine): line is LevelLine {
  return line.type === 'level.call' || line.type === 'level.draft' || line.type === 'level.end';
}

/** GM → server: everyone named gets the level-up screen on their phone. */
export interface LevelCallStart { type: 'level-call'; characters: string[] }
/** Player → server: what I chose; sent again replaces it, until the GM confirms. */
export interface LevelDraft { type: 'level-draft'; choice: LevelUpChoice }
/** GM → server: write the level for everyone who has chosen. */
export interface LevelConfirm { type: 'level-confirm' }
/** GM → server: call it off; nothing is written. */
export interface LevelCancel { type: 'level-cancel' }

/** Where one character stands in a called level. */
export interface LevelCallEntry {
  character: string;
  /** thinking — not sent yet; chosen — sent and complete; done — written into the sheet. */
  status: 'thinking' | 'chosen' | 'done';
  /** What was chosen, as the GM reads it. */
  text?: string;
}

/** Server → screens: the level called right now, or null. A phone gets its own entry only. */
export interface LevelCallMessage {
  type: 'level-call';
  call: { at: number; entries: LevelCallEntry[] } | null;
  /**
   * How the call has just ended, said once at that moment (F-213): confirming everyone
   * closes the call at once, and without this the phones only saw it vanish. A screen that
   * opens later is not told — it already shows the sheet as it is.
   */
  ended?: LevelCallEnded;
}

/** The end of a level call, as one screen may hear it: the GM — everyone, a phone — itself. */
export interface LevelCallEnded {
  reason: 'confirmed' | 'cancelled';
  entries: LevelCallEntry[];
}

export function parseLevelCall(data: unknown): LevelCallStart | string {
  if (typeof data !== 'object' || data === null) return 'не оголошення рівня';
  const o = data as Record<string, unknown>;
  const list = o['characters'];
  if (!Array.isArray(list) || list.length === 0 || list.length > 12) return 'назви, кому рівень';
  if (!list.every((c) => typeof c === 'string' && c !== '' && c.length <= 80)) return 'назви, кому рівень';
  return { type: 'level-call', characters: [...new Set(list as string[])] };
}

export function parseLevelDraft(data: unknown): LevelDraft | string {
  if (typeof data !== 'object' || data === null) return 'не вибір рівня';
  const choice = parseRawChoice({ type: 'raw-choice', character: 'self', choice: (data as Record<string, unknown>)['choice'] });
  if (typeof choice === 'string') return choice;
  if (choice.choice.kind !== 'level-up') return 'не вибір рівня';
  return { type: 'level-draft', choice: choice.choice };
}

// ─────────────────────────────────────────────────────────────────────────────
// "Ask the player" (F-138): one owed choice of a past level, sent to one phone as one
// question. The answer is written the F-135 way; the question itself is a log line.
// ─────────────────────────────────────────────────────────────────────────────

/** One question on one phone: what is owed and the options, as the gap names them. */
export interface Question {
  id: string;
  character: string;
  /** The gap, word for word as the GM's chip says it — the key the server finds it by. */
  text: string;
  choose: string;
  write: { kind: 'species-ability' | 'feat-ability'; abilities: string[]; feat?: string };
}

export type QuestionLine =
  | { id: string; at: number; author: Author; type: 'question.ask'; question: Question }
  | { id: string; at: number; author: Author; type: 'question.end'; question: string; reason: 'answered' | 'cancelled' };

export function isQuestionLine(line: LogLine): line is QuestionLine {
  return line.type === 'question.ask' || line.type === 'question.end';
}

/** GM → server: ask this character the question of this gap (named by its text). */
export interface AskPlayer { type: 'ask'; character: string; gap: string }
/** Player → server: the answer to one question. */
export interface AnswerQuestion { type: 'answer'; question: string; ability: string }
/** Server → screens: the open questions — the GM's all, a phone its own. */
export interface QuestionsMessage { type: 'questions'; questions: Question[] }

export function parseAsk(data: unknown): AskPlayer | string {
  if (typeof data !== 'object' || data === null) return 'не питання';
  const o = data as Record<string, unknown>;
  if (typeof o['character'] !== 'string' || o['character'] === '' || o['character'].length > 80) return 'не названо персонажа';
  if (typeof o['gap'] !== 'string' || o['gap'] === '' || o['gap'].length > 200) return 'не названо, про що питати';
  return { type: 'ask', character: o['character'], gap: o['gap'] };
}

export function parseAnswer(data: unknown): AnswerQuestion | string {
  if (typeof data !== 'object' || data === null) return 'не відповідь';
  const o = data as Record<string, unknown>;
  if (typeof o['question'] !== 'string' || o['question'] === '' || o['question'].length > 80) return 'не названо питання';
  if (typeof o['ability'] !== 'string' || !ABILITY_KEYS.includes(o['ability'])) return 'такої характеристики немає';
  return { type: 'answer', question: o['question'], ability: o['ability'] };
}

/** What a companion's level still lacks (F-139) — the button and the server say the same. */
export function companionLevelMissing(plan: CompanionLevelPlan, choice: CompanionLevelChoice): string[] {
  const out: string[] = plan.unsupported.map((u) => `${u}: застосунок ще не вміє — впиши в лист дроїда руками`);
  const faces = plan.hitDie.faces;
  if (!Number.isInteger(choice.hitPoints) || choice.hitPoints < 1 || choice.hitPoints > faces) {
    out.push(`ХП: впиши, що випало на d${faces} (від 1 до ${faces}), або візьми середнє`);
  }
  if (plan.improvement) {
    const entries = Object.entries(choice.improvement?.abilities ?? {}).filter(([, v]) => v !== 0);
    const sum = entries.reduce((s, [, v]) => s + v, 0);
    if (sum !== 2 || entries.some(([k, v]) => !ABILITY_KEYS.includes(k) || v < 1 || v > 2)) {
      out.push('приріст: рівно +2 разом — дві характеристики по +1 або одна +2');
    }
    for (const [k, v] of entries) if ((plan.abilityScores[k] ?? 0) + v > 20) out.push(`${k}: не більше 20`);
  } else if (choice.improvement !== undefined) out.push('цей рівень приросту не дає');
  if (plan.companionClass && (choice.companionClass ?? '').trim() === '') out.push('клас компаньйона: впиши назву з книги');
  if (plan.trait && (choice.trait ?? '').trim() === '') out.push('нова риса: впиши назву з книги');
  return out;
}

/** What a tier-up still lacks (F-140) — the button and the server say the same. */
export function shipTierMissing(plan: ShipTierPlan, choice: ShipTierChoice): string[] {
  const out: string[] = plan.unsupported.map((u) => `${u}: застосунок ще не вміє — впиши в лист корабля руками`);
  if (plan.improvement) {
    const entries = Object.entries(choice.improvement?.abilities ?? {}).filter(([, v]) => v !== 0);
    const sum = entries.reduce((total, [, v]) => total + v, 0);
    if (sum !== 2 || entries.some(([k, v]) => !ABILITY_KEYS.includes(k) || v < 1 || v > 2)) {
      out.push('приріст: рівно +2 разом — дві характеристики корабля по +1 або одна +2');
    }
    for (const [k, v] of entries) if ((plan.abilityScores[k] ?? 0) + v > 20) out.push(`${k}: не більше 20`);
  } else if (choice.improvement !== undefined) out.push('цей тір приросту не дає');
  return out;
}

/** What a rank-up still lacks (F-140). */
export function deploymentRankMissing(plan: DeploymentRankPlan, choice: DeploymentRankChoice): string[] {
  const out: string[] = [];
  const pick = (what: string, need: number, options: string[], got: string[]): void => {
    if (new Set(got).size !== got.length) out.push(`${what}: одне й те саме двічі`);
    const unknown = got.filter((n) => !options.includes(n));
    if (unknown.length > 0) out.push(`${what}: «${unknown.join('», «')}» — не з доступних`);
    if (got.length !== need) out.push(`${what}: вибери ${need}, вибрано ${got.length}`);
  };
  pick('прийоми', plan.techniques.count, plan.techniques.options, choice.techniques);
  pick('авантюри', plan.ventures.count, plan.ventures.options.map((v) => v.name), choice.ventures);
  return out;
}

/**
 * Server → screens, in the hot-update mode (F-141): reload the page — a new build is in;
 * and, for the GM only, what broke in the last update. The game goes on either way.
 */
export interface HotMessage {
  type: 'hot';
  reload: boolean;
  problem: string | null;
}

// ── F-188 · The machine block inside the owner's story ────────────────────────────────
//
// A scene of the owner's own file may carry a block the app reads as DATA rather than
// text: the enemies of the fight, the enemy ships, the loot. The fence is an ordinary
// Markdown one with an info string, so the file stays a readable .md and opens anywhere;
// everything outside the block stays text, exactly as it was (F-161).
//
// The format is the SHORT LINE, not the homebrew JSON. That was the open question of the
// order and the owner's own default: he writes the story by hand, in his own folder, and
// a line he can type without counting brackets is the one he will actually write. JSON
// stays where a JSON editor already exists — state/homebrew/items.json (F-068).
//
// Nothing here touches the disk, and nothing here starts a fight: the block only says
// what a press COULD do. The press itself is the GM's, and only what he presses becomes
// a line in the event log — the story stays out of the repository.

/** The fences this block is written behind. Anything else is an ordinary printout. */
export const STORY_BLOCK_TAGS = ['holotable', 'холотейбл'] as const;

/** The most rows one block may carry, so a pasted archive cannot fill the screen. */
export const STORY_BLOCK_ROWS = 40;

/** A statblock the owner wrote himself: whatever he gave, and nothing invented. */
export interface StoryStatblock {
  name: string;
  /** Armour class. Absent means the GM is asked, as hit points are in F-055. */
  ac?: number;
  /** Hit points of each. Absent means the GM is asked. */
  hp?: number;
  attacks?: { name: string; toHit: number; text?: string }[];
  /** How hard it is, in the owner's own words, whatever he wrote after the challenge key. */
  challenge?: string;
  note?: string;
}

/** One row of the block: what a button would do. */
export type StoryRow =
  | {
    kind: 'enemy';
    /** What the owner wrote: a bestiary name or key, or a name of his own. */
    name: string;
    count: number;
    /** His own numbers. Absent means the row names a creature of the book. */
    own?: StoryStatblock;
  }
  | { kind: 'item'; name: string; count: number; /** Who gets it, in his words. */ to?: string }
  | { kind: 'ship'; name: string; size: EnemyShipSize; tier: number; count: number };

/** One row of his, and which of his files it stands in: what the search lists offer. */
export interface StorySource {
  file: string;
  row: StoryRow;
}

export interface StoryBlock {
  rows: StoryRow[];
  /** What could not be read, in Ukrainian, line by line. A broken row is named, not thrown. */
  problems: string[];
}

/** The word that opens a row, and what it means. Several spellings: he writes by hand. */
const ROW_WORDS: Record<string, StoryRow['kind']> = {
  'ворог': 'enemy', 'вороги': 'enemy', 'бій': 'enemy', 'нпс': 'enemy',
  'предмет': 'item', 'предмети': 'item', 'річ': 'item', 'лут': 'item',
  'корабель': 'ship', 'кораблі': 'ship',
};

/** Ship sizes as the owner says them, mapped to the book's own words (SotG). */
const SIZE_WORDS: Record<string, EnemyShipSize> = {
  'крихітний': 'Tiny', 'малий': 'Small', 'середній': 'Medium',
  'великий': 'Large', 'величезний': 'Huge', 'гігантський': 'Gargantuan',
};

/** "×3", "x3", "*3" — how many of them. Returns the rest of the text and the count. */
function countIn(text: string): { text: string; count: number } {
  const found = /\s*[×xх*]\s*(\d{1,2})\s*$/i.exec(text);
  if (found === null) return { text: text.trim(), count: 1 };
  const count = Number(found[1]);
  return { text: text.slice(0, found.index).trim(), count: count >= 1 ? count : 1 };
}

/** The numbers after the dash: armour class, hit points and attacks, in his own keys. */
function statsIn(text: string, name: string): StoryStatblock {
  const out: StoryStatblock = { name };
  const attacks: { name: string; toHit: number; text?: string }[] = [];
  // Split on commas that are not inside brackets, so an attack whose damage text has a
  // comma of its own — "(1d8+3, piercing)" — stays one attack and not two.
  const pieces: string[] = [];
  let held = '';
  let depth = 0;
  for (const letter of text) {
    if (letter === '(') depth += 1;
    if (letter === ')') depth = Math.max(0, depth - 1);
    if (letter === ',' && depth === 0) {
      pieces.push(held);
      held = '';
      continue;
    }
    held += letter;
  }
  pieces.push(held);
  for (const raw of pieces) {
    const piece = raw.trim();
    if (piece === '') continue;
    const ac = /^(?:кб|ac)\s*:?\s*(\d{1,2})$/i.exec(piece);
    if (ac !== null) {
      out.ac = Number(ac[1]);
      continue;
    }
    const hp = /^(?:хп|hp)\s*:?\s*(\d{1,4})$/i.exec(piece);
    if (hp !== null) {
      out.hp = Number(hp[1]);
      continue;
    }
    const challenge = /^(?:загроза|cr)\s*:?\s*(.+)$/i.exec(piece);
    if (challenge !== null) {
      out.challenge = (challenge[1] ?? '').trim();
      continue;
    }
    const attack = /^(?:атака|attack)\s*:?\s*(.+?)\s*([+-]\d{1,2})\s*(?:\((.+)\))?$/i.exec(piece);
    if (attack !== null) {
      attacks.push({
        name: (attack[1] ?? '').trim(),
        toHit: Number(attack[2]),
        ...(attack[3] === undefined ? {} : { text: attack[3].trim() }),
      });
      continue;
    }
    // Anything else he wrote stays his note, word for word: it is shown, never parsed.
    out.note = out.note === undefined ? piece : `${out.note}, ${piece}`;
  }
  if (attacks.length > 0) out.attacks = attacks;
  return out;
}

/** The text before the dash and the text after it, for a row that carries numbers. */
function splitAtDash(text: string): { head: string; tail: string | null } {
  const at = text.search(/\s[—–-]\s/);
  if (at < 0) return { head: text.trim(), tail: null };
  return { head: text.slice(0, at).trim(), tail: text.slice(at + 3).trim() };
}

function enemyRow(text: string): StoryRow | string {
  const { head, tail } = splitAtDash(text);
  // "×3" may stand after the name or at the very end of the numbers: both read the same.
  const named = countIn(head);
  const afterStats = tail === null ? null : countIn(tail);
  const name = named.text;
  if (name === '') return 'не названо, хто саме';
  const count = afterStats !== null && afterStats.count > 1 ? afterStats.count : named.count;
  if (tail === null) return { kind: 'enemy', name, count };
  return { kind: 'enemy', name, count, own: statsIn(afterStats?.text ?? tail, name) };
}

function itemRow(text: string): StoryRow | string {
  const arrow = text.search(/\s*(?:→|->|➝)\s*/);
  const body = arrow < 0 ? text : text.slice(0, arrow);
  const to = arrow < 0 ? undefined : text.replace(/^[\s\S]*?(?:→|->|➝)\s*/, '').trim();
  const { text: name, count } = countIn(body);
  if (name === '') return 'не названо, який предмет';
  return { kind: 'item', name, count, ...(to === undefined || to === '' ? {} : { to }) };
}

function shipRow(text: string): StoryRow | string {
  const { head, tail } = splitAtDash(text);
  const counted = countIn(head);
  const afterStats = tail === null ? null : countIn(tail);
  const name = counted.text;
  if (name === '') return 'не названо, який корабель';
  if (tail === null) return 'кораблю треба розмір і тір: «Перехоплювач — середній, тір 2»';
  const said = afterStats?.text ?? tail;
  let size: EnemyShipSize | undefined;
  for (const [word, book] of Object.entries(SIZE_WORDS)) {
    if (new RegExp(`(^|[\\s,])${word}([\\s,]|$)`, 'i').test(said)) size = book;
  }
  for (const book of ENEMY_SHIP_SIZES) {
    if (new RegExp(`(^|[\\s,])${book}([\\s,]|$)`, 'i').test(said)) size = book;
  }
  if (size === undefined) return `розмір корабля — одне зі слів: ${Object.keys(SIZE_WORDS).join(', ')}`;
  const tier = /(?:тір|tier)\s*:?\s*(\d)/i.exec(said);
  if (tier === null) return 'кораблю треба тір: «тір 2»';
  const count = afterStats !== null && afterStats.count > 1 ? afterStats.count : counted.count;
  return { kind: 'ship', name, size, tier: Number(tier[1]), count };
}

/**
 * Reads one block's text into rows. Every row that cannot be read is NAMED, with its
 * line number, and the rest of the block still works: a typo in the fourth row must not
 * take the fight away five minutes before it starts (F-055 does the same with numbers).
 */
export function readStoryBlock(text: string): StoryBlock {
  const rows: StoryRow[] = [];
  const problems: string[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#') || line.startsWith('//')) continue;
    if (rows.length >= STORY_BLOCK_ROWS) {
      problems.push(`рядків у блоці більше ${STORY_BLOCK_ROWS} — решту не читаю`);
      break;
    }
    const colon = line.indexOf(':');
    if (colon < 0) {
      problems.push(`рядок ${i + 1}: треба «ворог:», «предмет:» або «корабель:» на початку`);
      continue;
    }
    const word = line.slice(0, colon).trim().toLowerCase();
    const kind = ROW_WORDS[word];
    if (kind === undefined) {
      problems.push(`рядок ${i + 1}: не знаю слова «${line.slice(0, colon).trim()}» — буває «ворог», «предмет», «корабель»`);
      continue;
    }
    const body = line.slice(colon + 1).trim();
    const made = kind === 'enemy' ? enemyRow(body) : kind === 'item' ? itemRow(body) : shipRow(body);
    if (typeof made === 'string') problems.push(`рядок ${i + 1}: ${made}`);
    else rows.push(made);
  }
  return { rows, problems };
}

/**
 * Every machine block of one piece of text, read as one. The fence is matched on its info
 * string, so an ordinary printout block beside it stays a printout and still goes to the
 * phones (F-162) — which is the whole point of giving this one a tag of its own.
 */
export function storyBlocksIn(text: string): StoryBlock {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rows: StoryRow[] = [];
  const problems: string[] = [];
  /** outside a fence, inside ours, or inside somebody else's printout. */
  let where: 'out' | 'ours' | 'other' = 'out';
  let held: string[] = [];
  const keep = (): void => {
    const read = readStoryBlock(held.join('\n'));
    rows.push(...read.rows);
    problems.push(...read.problems);
    held = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      if (where === 'ours') keep();
      if (where !== 'out') {
        where = 'out';
        continue;
      }
      const tag = line.slice(3).trim().toLowerCase();
      where = (STORY_BLOCK_TAGS as readonly string[]).includes(tag) ? 'ours' : 'other';
      continue;
    }
    if (where === 'ours') held.push(raw);
  }
  // An unclosed fence still gives its rows, as the renderer gives its text.
  if (where === 'ours') keep();
  return { rows, problems };
}

/** The most attacks one statblock of his own may carry. */
export const STORY_ATTACKS_MAX = 8;

/**
 * What is wrong with a statblock of the owner's own, in words — or the statblock itself,
 * cleaned up. It arrives over the socket like anything else, so it is checked like
 * anything else: nothing here trusts that the screen sent what the parser produced.
 */
export function checkStoryStatblock(value: unknown): StoryStatblock | string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'статблок — обʼєкт';
  const o = value as Record<string, unknown>;
  const name = o['name'];
  if (typeof name !== 'string' || name.trim() === '' || name.length > ENEMY_NAME_MAX) {
    return `імʼя — від 1 до ${ENEMY_NAME_MAX} знаків`;
  }
  const whole = (what: unknown, label: string, top: number): number | string | undefined => {
    if (what === undefined) return undefined;
    if (typeof what !== 'number' || !Number.isInteger(what) || what < 1 || what > top) return `${label} — ціле число від 1 до ${top}`;
    return what;
  };
  const ac = whole(o['ac'], 'КБ', 40);
  if (typeof ac === 'string') return ac;
  const hp = whole(o['hp'], 'ХП', 9999);
  if (typeof hp === 'string') return hp;
  const attacks: StoryStatblock['attacks'] = [];
  const raw = o['attacks'] ?? [];
  if (!Array.isArray(raw)) return 'атаки — список';
  if (raw.length > STORY_ATTACKS_MAX) return `атак не більше ${STORY_ATTACKS_MAX}`;
  for (const one of raw as Record<string, unknown>[]) {
    const attackName = one?.['name'];
    const toHit = one?.['toHit'];
    if (typeof attackName !== 'string' || attackName.trim() === '' || attackName.length > ENEMY_NAME_MAX) return 'в атаки має бути назва';
    if (typeof toHit !== 'number' || !Number.isInteger(toHit) || Math.abs(toHit) > 30) return 'влучання атаки — ціле число';
    const text = one['text'];
    if (text !== undefined && (typeof text !== 'string' || text.length > 200)) return 'опис атаки — до 200 знаків';
    attacks.push({ name: attackName.trim(), toHit, ...(typeof text === 'string' && text !== '' ? { text } : {}) });
  }
  const words = (what: unknown, label: string, top: number): string | undefined | { problem: string } => {
    if (what === undefined) return undefined;
    if (typeof what !== 'string') return { problem: `${label} — текст` };
    if (what.length > top) return { problem: `${label} — до ${top} знаків` };
    return what.trim() === '' ? undefined : what.trim();
  };
  const challenge = words(o['challenge'], 'загроза', 40);
  if (typeof challenge === 'object') return challenge.problem;
  const note = words(o['note'], 'нотатка', 200);
  if (typeof note === 'object') return note.problem;
  return {
    name: name.trim(),
    ...(ac === undefined ? {} : { ac }),
    ...(hp === undefined ? {} : { hp }),
    ...(attacks.length === 0 ? {} : { attacks }),
    ...(challenge === undefined ? {} : { challenge }),
    ...(note === undefined ? {} : { note }),
  };
}

/**
 * The id an enemy of his own stands under in the fight. His names are Ukrainian, and an
 * id has to be one word of plain letters, so the name is hashed rather than transliterated:
 * two different names must never land on one id, or the two of them would share their
 * numbering and their hit points. The number after it tells two of the same kind apart,
 * exactly as it does for a creature of the bestiary.
 */
export function storyEnemySlug(name: string): string {
  const plain = name.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < plain.length; i += 1) {
    hash ^= plain.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const latin = plain.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `own-${latin === '' ? '' : `${latin}-`}${(hash >>> 0).toString(36)}`;
}
