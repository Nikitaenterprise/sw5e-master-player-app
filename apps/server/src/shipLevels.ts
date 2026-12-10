// The ship's tier and the crew's deployment ranks (F-140).
//
// Two separate things in the book (Starships of the Galaxy): a tier is bought for the
// ship with effort and credits; a rank is earned by the crew member with prestige from
// encounters. Both are the GM's call, so both are a button on the GM's screen, and both
// are written the F-135 way — the tier into the ship's sheet, the rank into the crew
// member's deployment sheet.
//
// Nothing here works a number out itself: what a tier moves (hull, shields, armour,
// dice, power die, modification slots) is the engine run on the ship before and after.
import type { DeploymentRankChoice, DeploymentRankPlan, RawChange, ShipTierChoice, ShipTierPlan } from '@holotable/protocol';
import { deploymentRankMissing, shipTierMissing } from '@holotable/protocol';
import type { Compendium } from '../../../packages/compendium/src/index.js';
import { computeShip } from '../../../packages/engine/src/ship.js';
import { techniqueNames } from '../../../packages/engine/src/roles.js';
import { techniquesAtRank, venturesAtRank, type RawDeploymentSheet } from '../../../packages/schema/src/rawDeployment.js';
import type { RawShip } from '../../../packages/schema/src/rawShip.js';

/** Tier features that are a choice the app does not make yet. */
const CHOICE_FEATURES = ['Role Specialization'];

const ABILITY_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура',
  Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

/** What the next tier gives, or null at the 5th. */
export function tierPlan(raw: RawShip, compendium: Compendium): ShipTierPlan | null {
  const tier = raw.tier + 1;
  if (tier > 5) return null;
  const size = compendium.all('starship-base-size').find((d) => d.name === raw.size) as Record<string, unknown> | undefined;
  const rows = ((size?.['tierProgression'] as { tiers?: { tier: number; features?: string[] }[] } | undefined)?.tiers ?? []);
  const features = rows.find((r) => r.tier === tier)?.features ?? [];
  const before = computeShip(raw, compendium);
  const after = computeShip({ ...raw, tier }, compendium);
  const changes: ShipTierPlan['changes'] = [];
  const add = (label: string, from: string, to: string): void => { if (from !== to) changes.push({ label, from, to }); };
  add('Кубики корпусу', `${before.hull.dice.count}${before.hull.dice.size}`, `${after.hull.dice.count}${after.hull.dice.size}`);
  add('Максимум корпусу', String(before.hull.max), String(after.hull.max));
  add('Максимум щитів', String(before.shields?.max ?? 0), String(after.shields?.max ?? 0));
  add('КБ', String(before.armorClass), String(after.armorClass));
  add('Кубик живлення', before.power.die, after.power.die);
  add('Слоти модифікацій', String(before.modificationSlots.max), String(after.modificationSlots.max));
  return {
    tier,
    features: features.filter((f) => f !== 'Ability Score Increase'),
    improvement: features.includes('Ability Score Increase'),
    abilityScores: Object.fromEntries(Object.entries(before.abilities).map(([k, v]) => [k, v.score])),
    changes,
    unsupported: features.filter((f) => CHOICE_FEATURES.includes(f)),
  };
}

/** The ship one tier up: the tier and the increase that comes with it, nothing computed. */
export function tierChanges(raw: RawShip, compendium: Compendium, choice: ShipTierChoice): { changes: RawChange[]; text: string } | { refused: string } {
  const plan = tierPlan(raw, compendium);
  if (plan === null) return { refused: 'вищого тіра в книзі немає — це вже 5' };
  const missing = shipTierMissing(plan, choice);
  if (missing.length > 0) return { refused: missing.join('; ') };
  const changes: RawChange[] = [{ path: ['tier'], from: raw.tier, to: plan.tier }];
  const said: string[] = [];
  if (choice.improvement !== undefined) {
    const raised = Object.entries(choice.improvement.abilities).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }));
    changes.push({
      path: ['abilityScoreImprovements'],
      from: raw.abilityScoreImprovements,
      to: [...(raw.abilityScoreImprovements ?? []), { tier: plan.tier, abilitiesIncreased: raised }],
    });
    said.push(raised.map((r) => `+${r.value} ${ABILITY_UK[r.name] ?? r.name}`).join(', '));
  }
  return { changes, text: `тір ${raw.tier} → ${plan.tier}${said.length > 0 ? ` · ${said.join(' · ')}` : ''}` };
}

/** What the next rank at one deployment asks for, or null at the 5th or without that deployment. */
export function rankPlan(sheet: RawDeploymentSheet, deployment: string, compendium: Compendium): DeploymentRankPlan | null {
  const entry = sheet.deployments.find((d) => d.name === deployment);
  if (entry === undefined || entry.rank >= 5) return null;
  const rank = entry.rank + 1;
  const station = compendium.get('starship-deployment', deployment) as Record<string, unknown> | undefined;
  const progression = Array.isArray(station?.['rankProgression']) ? station['rankProgression'] as Record<string, unknown>[] : [];
  const features = (progression.find((p) => p['rank'] === rank)?.['features'] as string[] | undefined) ?? [];
  const techniques = entry.techniques ?? [];
  const ventures = entry.ventures ?? [];
  const known = new Set([...techniques, ...ventures]);
  return {
    deployment,
    rank,
    features,
    techniques: {
      count: Math.max(0, techniquesAtRank(rank) - techniques.length),
      options: techniqueNames(compendium, deployment).filter((n) => !known.has(n)),
    },
    ventures: {
      count: Math.max(0, venturesAtRank(rank) - ventures.length),
      options: compendium.all('starship-venture').filter((v) => !known.has(v.name)).map((v) => {
        const prerequisites = Array.isArray(v['prerequisites']) ? v['prerequisites'] as Record<string, unknown>[] : [];
        const words = prerequisites.map((p) => String(p['text'] ?? '')).filter((t) => t !== '').join(', ');
        return { name: v.name, ...(words === '' ? {} : { prerequisite: words }) };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    },
  };
}

/** One rank more: the rank, and the techniques and ventures added to the sheet's lists. */
export function rankChanges(sheet: RawDeploymentSheet, compendium: Compendium, choice: DeploymentRankChoice): { changes: RawChange[]; text: string } | { refused: string } {
  const plan = rankPlan(sheet, choice.deployment, compendium);
  if (plan === null) return { refused: `посади ${choice.deployment} у листі немає або вона вже 5 рангу` };
  const missing = deploymentRankMissing(plan, choice);
  if (missing.length > 0) return { refused: missing.join('; ') };
  const index = sheet.deployments.findIndex((d) => d.name === choice.deployment);
  const entry = sheet.deployments[index];
  if (entry === undefined) return { refused: 'посади в листі немає' };
  const at = (field: string): (string | number)[] => ['deployments', index, field];
  const changes: RawChange[] = [{ path: at('rank'), from: entry.rank, to: plan.rank }];
  if (choice.techniques.length > 0) changes.push({ path: at('techniques'), from: entry.techniques, to: [...(entry.techniques ?? []), ...choice.techniques] });
  if (choice.ventures.length > 0) changes.push({ path: at('ventures'), from: entry.ventures, to: [...(entry.ventures ?? []), ...choice.ventures] });
  const said = [...choice.techniques, ...choice.ventures];
  return { changes, text: `${choice.deployment}: ранг ${entry.rank} → ${plan.rank}${said.length > 0 ? ` · ${said.join(', ')}` : ''}` };
}
