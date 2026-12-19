// The one sheet every look shows (F-189). The same numbers in all sixty, or the owner
// would compare contents instead of looks.
//
// They are Sandra Vong's real numbers as the engine computes them from the frozen export
// in tests/fixtures; tests/f189-look-gallery.test.ts recomputes them and fails if the two
// drift apart. Only the moment of the evening is invented: she is wounded (14 of 19) and
// has spent 7 Force points — so every look must show "now" next to "max".

export interface LookAbility {
  /** Three letters as the app's sheet shows them. */
  short: string;
  /** Ukrainian name with the English one, as the books use it. */
  name: string;
  key: 'Strength' | 'Dexterity' | 'Constitution' | 'Intelligence' | 'Wisdom' | 'Charisma';
  score: number;
  mod: number;
  save: number;
  proficient: boolean;
}

export interface LookData {
  name: string;
  species: string;
  className: string;
  level: number;
  archetype: string;
  background: string;
  hp: { now: number; max: number };
  armorClass: number;
  initiative: number;
  speed: number;
  proficiency: number;
  passivePerception: number;
  force: { now: number; max: number; dc: number; attack: number };
  hitDice: { size: string; count: number };
  abilities: LookAbility[];
  /** The proficient skills — what a phone shows first. */
  skills: { name: string; key: string; mod: number }[];
  attacks: { name: string; toHit: number; damage: string }[];
  powers: string[];
  feature: { name: string; uses: number; of: number };
  credits: number;
}

export const LOOK_DATA: LookData = {
  name: 'Сандра Вонг',
  species: 'Human',
  className: 'Consular',
  level: 4,
  archetype: 'Way of Suggestion',
  background: 'Sith',
  hp: { now: 14, max: 19 },
  armorClass: 11,
  initiative: 1,
  speed: 30,
  proficiency: 2,
  passivePerception: 13,
  force: { now: 12, max: 19, dc: 13, attack: 5 },
  hitDice: { size: 'd6', count: 4 },
  abilities: [
    { short: 'СИЛ', name: 'Сила (Strength)', key: 'Strength', score: 10, mod: 0, save: 0, proficient: false },
    { short: 'СПР', name: 'Спритність (Dexterity)', key: 'Dexterity', score: 13, mod: 1, save: 1, proficient: false },
    { short: 'СТА', name: 'Статура (Constitution)', key: 'Constitution', score: 11, mod: 0, save: 0, proficient: false },
    { short: 'ІНТ', name: 'Інтелект (Intelligence)', key: 'Intelligence', score: 9, mod: -1, save: -1, proficient: false },
    { short: 'МДР', name: 'Мудрість (Wisdom)', key: 'Wisdom', score: 16, mod: 3, save: 5, proficient: true },
    { short: 'ХАР', name: 'Харизма (Charisma)', key: 'Charisma', score: 16, mod: 3, save: 5, proficient: true },
  ],
  skills: [
    { name: 'Проникливість (Insight)', key: 'Insight', mod: 5 },
    { name: 'Медицина (Medicine)', key: 'Medicine', mod: 5 },
    { name: 'Переконання (Persuasion)', key: 'Persuasion', mod: 5 },
  ],
  attacks: [
    { name: 'Vibrostaff', toHit: 2, damage: '1d6 kinetic' },
    { name: 'Lightsaber', toHit: 2, damage: '1d6 energy' },
  ],
  powers: ['Force Lightning', 'Affect Mind', 'Mind Spike', 'Saber Reflect'],
  feature: { name: 'Force Shield', uses: 1, of: 2 },
  credits: 5803,
};

/** "+3", "−1", "+0": the sign the sheet always shows, with a real minus. */
export function signed(n: number): string {
  return n < 0 ? `−${String(-n)}` : `+${String(n)}`;
}

/** Share of the bar: 14 of 19 → 74. */
export function percent(now: number, max: number): number {
  return max <= 0 ? 0 : Math.round((now / max) * 100);
}

/**
 * The marks every look must carry, as text. A look may lay them out any way it likes,
 * but none may be missing: tests/f189-look-gallery.test.ts looks for each one.
 */
export function requiredMarks(d: LookData): string[] {
  return [
    d.name,
    String(d.hp.now), String(d.hp.max),
    String(d.armorClass),
    signed(d.initiative),
    String(d.speed),
    String(d.force.now), String(d.force.max), String(d.force.dc),
    ...d.abilities.map((a) => String(a.score)),
    ...d.abilities.map((a) => a.short),
    d.attacks[0]?.name ?? '',
  ];
}
