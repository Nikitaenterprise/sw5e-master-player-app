// Test for F-078. The fight budget, counted from the party itself (ADR 0008).
//
// There is no screen to accept this by, so the acceptance is here. What matters is not
// that the numbers are "right" — nobody can prove that about a home rule — but that
// they follow from the party in a way the GM can argue with: a beaten party gets a
// smaller fight, a party on its feet a bigger one, and every number says what it is
// made of.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { computeSummaries } from '../apps/server/src/sheets.js';
import {
  averageDamage, hitChance, fighterProfile, partyProfile, encounterBudget,
  DIFFICULTIES, DIFFICULTY_UK, ASSUMED_ENEMY_ARMOR_CLASS,
} from '../packages/engine/src/index.js';
import type { CharacterState } from '../packages/protocol/src/index.js';

const root = join(import.meta.dirname, '..');
// The frozen copy, never the owner's live files: a level-up must not turn this red (F-133).
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const party = Object.values(sheets);
const anam = sheets['anam-melekh'] as NonNullable<(typeof sheets)[string]>;

describe('F-078 бюджет бою й профіль партії', () => {
  it('середня шкода кидка рахується так, як її читає людина', () => {
    expect(averageDamage('1d12 + 3')).toBe(9.5);
    expect(averageDamage('2d6 + 3')).toBe(10);
    expect(averageDamage('1d4')).toBe(2.5);
    // An unarmed strike is written as a flat number plus a modifier.
    expect(averageDamage('1 + 3')).toBe(4);
    expect(averageDamage('1d6 - 1')).toBe(2.5);
    expect(averageDamage('нічого'), 'невідомий запис — нуль, а не падіння').toBe(0);
  });

  it('шанс влучити — d20 з підлогою й стелею книги', () => {
    expect(hitChance(5, 13)).toBeCloseTo(0.65, 5);
    expect(hitChance(0, 13)).toBeCloseTo(0.4, 5);
    // A natural 1 always misses and a natural 20 always hits.
    expect(hitChance(30, 13)).toBe(0.95);
    expect(hitChance(-10, 25)).toBe(0.05);
  });

  it('профіль бійця бере найкращу атаку, а не першу-ліпшу', () => {
    const profile = fighterProfile(anam, {});
    // Анам has an axe (1d12+3), a gauntlet (1d4+3) and a great-saber (2d6+3); the
    // great-saber lands the most on average.
    expect(profile.bestAttack?.name).toBe('Great-saber');
    expect(profile.bestAttack?.average).toBe(10);
    expect(profile.damagePerRound).toBeCloseTo(10 * hitChance(5, ASSUMED_ENEMY_ARMOR_CLASS), 2);
    expect(profile.hasMelee).toBe(true);
    expect(profile.hasRanged, 'у Анама далекої зброї немає').toBe(false);
    expect(profile.hitPointsNow).toBe(anam.maxHitPoints);
    expect(profile.down).toBe(false);
  });

  it('профіль бачить, що в бійця лишилось і що на ньому висить', () => {
    const state: CharacterState = {
      hitPointsLost: 20, temporaryHitPoints: 5, forcePointsUsed: 4,
      hitDiceUsed: { d12: 2 }, exhaustion: 1, conditions: ['Prone'],
    };
    const profile = fighterProfile(anam, state);
    expect(profile.hitPointsNow).toBe(anam.maxHitPoints - 20 + 5);
    expect(profile.left.hitDice).toBe(2);
    expect(profile.left.forcePoints).toBe((anam.forcePoints?.max ?? 0) - 4);
    expect(profile.exhaustion).toBe(1);
    expect(profile.conditions).toEqual(['Prone']);
  });

  it('той, хто лежить, не рахується як зброя — але рахується як життя', () => {
    const down = fighterProfile(anam, { hitPointsLost: anam.maxHitPoints });
    expect(down.down).toBe(true);
    expect(down.hitPointsNow).toBe(0);
    const profile = partyProfile(party, (slug) => (slug === 'anam-melekh' ? { hitPointsLost: anam.maxHitPoints } : {}));
    expect(profile.standing).toBe(party.length - 1);
    expect(profile.hitPointsMax, 'максимум партії не меншає від того, що хтось упав')
      .toBe(party.reduce((sum, sheet) => sum + sheet.maxHitPoints, 0));
    const whole = partyProfile(party);
    expect(profile.damagePerRound).toBeLessThan(whole.damagePerRound);
  });

  it('профіль партії пояснює своє число по людях', () => {
    const profile = partyProfile(party);
    expect(profile.fighters).toHaveLength(5);
    expect(profile.standing).toBe(5);
    expect(profile.averageLevel).toBe(4);
    expect(profile.freshness).toBe(1);
    expect(profile.explain.total).toBe(profile.damagePerRound);
    expect(profile.explain.parts).toHaveLength(5);
    expect(profile.explain.parts.map((part) => part.label).join(' ')).toContain('Анам');
    expect(profile.explain.notes.join(' ')).toContain('шанс влучити');
    // The sum of the parts is the whole: a GM must be able to check it in his head.
    const sum = profile.explain.parts.reduce((total, part) => total + part.value, 0);
    expect(Math.abs(sum - profile.damagePerRound)).toBeLessThan(0.11);
  });

  it('чотири складності ростуть одна за одною, і всі названі словами', () => {
    const profile = partyProfile(party);
    const budgets = DIFFICULTIES.map((difficulty) => encounterBudget(profile, difficulty));
    for (let i = 1; i < budgets.length; i += 1) {
      const previous = budgets[i - 1] as NonNullable<(typeof budgets)[number]>;
      const current = budgets[i] as NonNullable<(typeof budgets)[number]>;
      expect(current.enemyHitPoints, 'важчий бій — більше ворога').toBeGreaterThan(previous.enemyHitPoints);
      expect(current.hitPointsAtStake, 'важчий бій — дорожчий').toBeGreaterThan(previous.hitPointsAtStake);
    }
    expect(DIFFICULTIES.map((d) => DIFFICULTY_UK[d]))
      .toEqual(['розминка', 'нормальний', 'важкий', 'можуть загинути']);
  });

  it('побита партія дістає менший бюджет, ніж зранку', () => {
    const morning = partyProfile(party);
    const beaten = partyProfile(party, (slug) => ({ hitPointsLost: Math.floor((sheets[slug]?.maxHitPoints ?? 0) / 2) }));
    const a = encounterBudget(morning, 'normal');
    const b = encounterBudget(beaten, 'normal');
    expect(b.enemyHitPoints).toBeLessThan(a.enemyHitPoints);
    expect(b.enemyDamagePerRound).toBeLessThan(a.enemyDamagePerRound);
    expect(beaten.freshness).toBeLessThan(morning.freshness);
    expect(b.notes.join(' ')).toContain('Партія побита');
  });

  it('бюджет каже, з чого він вийшов, і зізнається, що це домашнє правило', () => {
    const budget = encounterBudget(partyProfile(party), 'hard');
    expect(budget.rounds).toBe(4);
    expect(budget.explain.total).toBe(budget.enemyHitPoints);
    expect(budget.explain.parts.map((part) => part.label)).toContain('раундів');
    expect(budget.explain.notes.join(' ')).toContain('ADR 0008');
    expect(budget.notes.join(' ')).toContain('важкий');
    // The promise of the difficulty, checked: the fight costs the share it says.
    const profile = partyProfile(party);
    expect(budget.hitPointsAtStake).toBe(Math.round(profile.hitPointsNow * 0.5));
    expect(budget.enemyDamagePerRound).toBe(Math.round(budget.hitPointsAtStake / 4));
  });

  it('порожній стіл не валить рушій', () => {
    const empty = partyProfile([]);
    expect(empty.standing).toBe(0);
    expect(empty.damagePerRound).toBe(0);
    expect(empty.freshness).toBe(1);
    const budget = encounterBudget(empty, 'normal');
    expect(budget.enemyHitPoints).toBe(0);
    expect(budget.enemyDamagePerRound).toBe(0);
  });
});
