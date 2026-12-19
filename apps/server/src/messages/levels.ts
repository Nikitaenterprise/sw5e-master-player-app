// Levels and the choices written into the files (F-135…F-140).
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import { parseRawChoice, parseRawUndo, parseLevelCall, parseLevelDraft, parseAsk, parseAnswer, type LevelCallEnded, type RawEvent } from '@holotable/protocol';
import { choiceChanges, companionLevelChanges, levelUpChanges, undoRaw, writeRaw } from '../rawWrites.js';
import { readCharacter, readCompanion, readDeployment, readShip } from '../sheetFiles.js';
import { rankChanges, tierChanges } from '../shipLevels.js';
import type { Game, Handler, Handlers } from './game.js';

export function levelsHandlers(game: Game) {
  const { send, compendium, log, sheets, broadcastLevelCall, characterFileChanged, charactersDir, describeDraft, levelCall, rawLines, rawOf, broadcastQuestions, questions, companions, companionsDir, deploymentsDir, fileWritten, shipsDir } = game;

  const levelCalled: Handler = ({ data, kind, socket, who, authorOf }) => {
    if (who.role !== 'gm') {
      send(socket, { type: 'refused', reason: 'рівень оголошує й підтверджує майстер' });
      return;
    }
    let ended: LevelCallEnded | undefined;
    if (kind === 'level-call') {
      const asked = parseLevelCall(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      const unknown = asked.characters.filter((c) => sheets[c] === undefined);
      if (unknown.length > 0) {
        send(socket, { type: 'refused', reason: `таких персонажів немає: ${unknown.join(', ')}` });
        return;
      }
      const refused = levelCall.start(authorOf(), asked.characters);
      if (refused !== null) send(socket, { type: 'refused', reason: refused });
    } else if (kind === 'level-cancel') {
      const entries = levelCall.entries(rawLines, describeDraft);
      if (entries.length > 0) ended = { reason: 'cancelled', entries };
      levelCall.end(authorOf(), 'cancelled');
    } else {
      const problems: string[] = [];
      for (const entry of levelCall.entries(rawLines, describeDraft)) {
        const choice = levelCall.draftOf(entry.character);
        if (entry.status !== 'chosen' || choice === undefined) continue;
        const raw = rawOf(entry.character);
        const planned = raw === null ? { refused: 'файл персонажа не читається' } : choiceChanges(raw, compendium, choice);
        const written = 'refused' in planned
          ? planned
          : writeRaw(charactersDir, log, entry.character, planned.changes, planned.text, authorOf());
        if ('refused' in written) {
          problems.push(`${sheets[entry.character]?.name ?? entry.character}: ${written.refused}`);
          continue;
        }
        rawLines.push(written);
        characterFileChanged(entry.character);
      }
      const after = levelCall.entries(rawLines, describeDraft);
      if (after.every((e) => e.status === 'done')) {
        if (after.length > 0) ended = { reason: 'confirmed', entries: after };
        levelCall.end(authorOf(), 'confirmed');
      }
      if (problems.length > 0) send(socket, { type: 'refused', reason: problems.join('; ') });
    }
    broadcastLevelCall(ended);
  };

  const raw: Handler = ({ data, kind, socket, who, authorOf }) => {
    if (who.role !== 'gm') {
      send(socket, { type: 'refused', reason: 'вибір у лист персонажа записує майстер' });
      return;
    }
    let written: RawEvent | { refused: string };
    if (kind === 'raw-choice') {
      const asked = parseRawChoice(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      if (asked.choice.kind === 'companion-level') {
        const summary = companions[asked.character];
        const owner = summary === undefined ? undefined : sheets[summary.owner];
        if (summary === undefined || owner === undefined) {
          send(socket, { type: 'refused', reason: 'такого компаньйона немає' });
          return;
        }
        const rawCompanion = readCompanion(companionsDir, asked.character);
        if (!rawCompanion.ok) {
          send(socket, { type: 'refused', reason: rawCompanion.problem });
          return;
        }
        const planned = companionLevelChanges(rawCompanion.value, owner.details.level, owner.name, compendium, asked.choice);
        const done = 'refused' in planned
          ? planned
          : writeRaw(companionsDir, log, asked.character, planned.changes, planned.text, authorOf(), undefined, 'companion');
        if ('refused' in done) {
          send(socket, { type: 'refused', reason: done.refused });
          return;
        }
        rawLines.push(done);
        fileWritten(done);
        return;
      }
      if (asked.choice.kind === 'ship-tier' || asked.choice.kind === 'deployment-rank') {
        const kind = asked.choice.kind === 'ship-tier' ? 'ship' as const : 'deployment' as const;
        const folder = kind === 'ship' ? shipsDir : deploymentsDir;
        const planFrom = (): ReturnType<typeof tierChanges> => {
          if (asked.choice.kind === 'ship-tier') {
            const ship = readShip(folder, asked.character);
            return ship.ok ? tierChanges(ship.value, compendium, asked.choice) : { refused: ship.problem };
          }
          if (asked.choice.kind !== 'deployment-rank') return { refused: 'невідомий вибір' };
          const sheet = readDeployment(folder, asked.character);
          return sheet.ok ? rankChanges(sheet.value, compendium, asked.choice) : { refused: sheet.problem };
        };
        const planned = planFrom();
        const done = 'refused' in planned
          ? planned
          : writeRaw(folder, log, asked.character, planned.changes, planned.text, authorOf(), undefined, kind);
        if ('refused' in done) {
          send(socket, { type: 'refused', reason: done.refused });
          return;
        }
        rawLines.push(done);
        fileWritten(done);
        return;
      }
      if (sheets[asked.character] === undefined) {
        send(socket, { type: 'refused', reason: 'такого персонажа немає' });
        return;
      }
      const raw = readCharacter(charactersDir, asked.character);
      if (!raw.ok) {
        send(socket, { type: 'refused', reason: raw.problem });
        return;
      }
      const planned = choiceChanges(raw.value, compendium, asked.choice);
      if ('refused' in planned) {
        send(socket, { type: 'refused', reason: planned.refused });
        return;
      }
      written = writeRaw(charactersDir, log, asked.character, planned.changes, planned.text, authorOf());
    } else {
      const asked = parseRawUndo(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      // Each line says which folder its file is in (F-139, F-140).
      const line = rawLines.find((r) => r.id === asked.event);
      const folder = { character: charactersDir, companion: companionsDir, ship: shipsDir, deployment: deploymentsDir }[line?.file ?? 'character'];
      written = undoRaw(folder, log, rawLines, asked.event, authorOf());
    }
    if ('refused' in written) {
      send(socket, { type: 'refused', reason: written.refused });
      return;
    }
    rawLines.push(written);
    fileWritten(written);
  };

  return {
    'level-call': levelCalled,
    'level-confirm': levelCalled,
    'level-cancel': levelCalled,
    'level-draft': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'player' || who.character === undefined) {
        send(socket, { type: 'refused', reason: 'вибір рівня надсилає гравець зі свого телефона' });
        return;
      }
      const asked = parseLevelDraft(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      const raw = rawOf(who.character);
      const built = raw === null ? { refused: 'файл персонажа не читається' } : levelUpChanges(raw, compendium, asked.choice);
      if ('refused' in built) {
        send(socket, { type: 'refused', reason: built.refused });
        return;
      }
      const refused = levelCall.draft(authorOf(), who.character, asked.choice);
      if (refused !== null) {
        send(socket, { type: 'refused', reason: refused });
        return;
      }
      broadcastLevelCall();
    },

    ask: ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'питає майстер' });
        return;
      }
      const asked = parseAsk(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      const gap = (sheets[asked.character]?.choices ?? []).find((g) => g.text === asked.gap);
      if (gap?.write === undefined) {
        send(socket, { type: 'refused', reason: 'такого пробілу немає, або його не вибрати одним дотиком' });
        return;
      }
      if (questions.asked(asked.character, gap.text)) {
        send(socket, { type: 'refused', reason: 'це вже спитано — чекай відповіді' });
        return;
      }
      questions.ask(authorOf(), { character: asked.character, text: gap.text, choose: gap.choose, write: gap.write });
      broadcastQuestions();
    },

    answer: ({ data, socket, who, authorOf }) => {
      const asked = parseAnswer(data);
      if (typeof asked === 'string') {
        send(socket, { type: 'refused', reason: asked });
        return;
      }
      const question = questions.get(asked.question);
      if (question === undefined || who.role !== 'player' || who.character !== question.character) {
        send(socket, { type: 'refused', reason: 'такого питання тобі немає' });
        return;
      }
      if (!question.write.abilities.includes(asked.ability)) {
        send(socket, { type: 'refused', reason: 'такого варіанта в питанні немає' });
        return;
      }
      const raw = rawOf(question.character);
      const choice = question.write.kind === 'feat-ability'
        ? { kind: 'feat-ability' as const, feat: question.write.feat ?? '', ability: asked.ability }
        : { kind: 'species-ability' as const, ability: asked.ability };
      const planned = raw === null ? { refused: 'файл персонажа не читається' } : choiceChanges(raw, compendium, choice);
      const written = 'refused' in planned
        ? planned
        : writeRaw(charactersDir, log, question.character, planned.changes, planned.text, authorOf());
      if ('refused' in written) {
        send(socket, { type: 'refused', reason: written.refused });
        return;
      }
      rawLines.push(written);
      questions.end(authorOf(), question.id, 'answered');
      characterFileChanged(question.character);
    },

    'raw-choice': raw,
    'raw-undo': raw,
  } satisfies Partial<Handlers>;
}
