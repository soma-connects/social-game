import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  dealInFriends, interpretUtterance, moveVoiceNames, nameSimilarity, orderTargets, renamePiece,
  startingVoiceState, TOO_ALIKE, VOICE_NAME_SETS, VoiceContext,
} from './voiceChess';

const context = (chess: Chess, voice = startingVoiceState('cosmic'), selected: string | null = null): VoiceContext => ({
  own: voice.names[chess.turn()],
  enemy: voice.names[chess.turn() === 'w' ? 'b' : 'w'],
  moves: chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to })),
  selected,
  flipped: chess.turn() === 'b',
});

/** Plays SAN moves, keeping names in step. */
function play(sans: string[], voice = startingVoiceState('cosmic')) {
  const chess = new Chess();
  for (const san of sans) voice = moveVoiceNames(voice, chess.move(san));
  return { chess, voice };
}

describe('name sets', () => {
  it.each(VOICE_NAME_SETS.map((s) => s.id))('%s: no two names on a side sound alike, and none is shared', (set) => {
    const { names } = startingVoiceState(set);
    const clashes: string[] = [];
    for (const side of [names.w, names.b]) {
      const list = Object.values(side).map((p) => p.name);
      expect(list).toHaveLength(16);
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
        if (nameSimilarity(a, b) >= 0.7) clashes.push(`${a}/${b}`);
      }));
    }
    expect(clashes).toEqual([]);
    const white = Object.values(names.w).map((p) => p.name);
    expect(Object.values(names.b).filter((p) => white.includes(p.name))).toEqual([]);
  });

  it.each(['cosmic', 'english', 'mixed'] as const)('%s: every movable piece answers to its own name', (set) => {
    const voice = startingVoiceState(set);
    // No pawns in the way, so that all sixteen could be called.
    for (const color of ['w', 'b'] as const) {
      for (const [square, piece] of Object.entries(voice.names[color])) {
        const ctx = { ...context(new Chess(), voice), own: voice.names[color], enemy: {}, moves: [{ from: square, to: 'e4' }] };
        expect(interpretUtterance(piece.name, ctx)).toMatchObject({ kind: 'select', square });
        expect(interpretUtterance(`${piece.name} 1`, ctx)).toEqual({ kind: 'move', from: square, to: 'e4' });
      }
    }
  });
});

describe('interpretUtterance', () => {
  const start = new Chess();
  const say = (text: string, selected: string | null = null, voice = startingVoiceState('cosmic')) =>
    interpretUtterance(text, context(start, voice, selected));

  it('raises a piece by name, misspelt or not', () => {
    expect(say('Meteor')).toMatchObject({ kind: 'select', square: 'b1' });
    expect(say('Meetior')).toMatchObject({ kind: 'select', square: 'b1' });
    expect(say('Dustee please')).toMatchObject({ kind: 'select', square: 'c2' });
  });

  it('numbers squares in reading order from the player’s side', () => {
    expect(orderTargets(['c3', 'a3', 'e4', 'e4'], false)).toEqual(['e4', 'a3', 'c3']);
    expect(orderTargets(['c6', 'a6', 'e5'], true)).toEqual(['e5', 'c6', 'a6']);
  });

  it('takes a number, digit or word, for the raised piece', () => {
    expect(say('2', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
    expect(say('two', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
    expect(say('to', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
    expect(say('Meteor number one')).toEqual({ kind: 'move', from: 'b1', to: 'a3' });
  });

  it('understands "go to" with the number or the square name on the badge', () => {
    const to = (sq: string) => ({ kind: 'move', from: 'b1', to: sq });
    for (const t of ['Meteor go to 1', 'Meteor, go to one.', 'Meteor go 2 1', 'Meteor go to A3', 'Meteor 1 A3']) expect([t, say(t)]).toEqual([t, to('a3')]);
    for (const t of ['Meteor go to 2', 'Meteor go to two', 'Meteor go to to', 'Meteor go to too', 'Meteor go to C3']) expect([t, say(t)]).toEqual([t, to('c3')]);
    expect(say('go to 1', 'b1')).toEqual(to('a3'));
    expect(say('Meteor go to')).toMatchObject({ kind: 'select', square: 'b1' });
  });

  it('does not take an unfinished "Meteor to…" as "Meteor two"', () => {
    expect(say('Meteor to')).toMatchObject({ kind: 'select', square: 'b1' });
    expect(say('Meteor to', 'b1')).toMatchObject({ kind: 'select', square: 'b1' });
  });

  it('takes board squares, and repairs a rhyming letter only when one fits', () => {
    expect(say('Meteor to c3')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
    expect(say('see three', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
    expect(say('b3', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'c3' });
  });

  it('never turns an illegal square into the option of the same number', () => {
    expect(say('h2', 'b1')).toMatchObject({ kind: 'bad_square', said: 'h2' });
    expect(say('9', 'b1')).toMatchObject({ kind: 'bad_square', said: '9' });
  });

  it('says so when a piece is blocked in', () => {
    expect(say('Apollo')).toEqual({ kind: 'stuck', name: 'Apollo' });
  });

  it('listens to what follows the last "no"', () => {
    expect(say('no', 'b1')).toEqual({ kind: 'cancel' });
    expect(say('two no', 'b1')).toEqual({ kind: 'cancel' });
    expect(say('two no one', 'b1')).toEqual({ kind: 'move', from: 'b1', to: 'a3' });
  });

  it('ignores table talk', () => {
    for (const chat of ['what are you doing', 'hurry up please', 'this guy is slow', 'who wants fried rice', 'I am winning this game', 'it is your turn', 'where is everybody', 'this is so funny', 'are we still playing', 'come on', 'sorry', 'is that serious', 'pocket', 'my phone is dying']) {
      expect([chat, say(chat).kind]).toEqual([chat, 'none']);
    }
  });

  it('captures by the victim’s name', () => {
    const { chess, voice } = play(['e4', 'd5']);
    // Vega is White's e-pawn, Juno is Black's d-pawn.
    expect(interpretUtterance('Vega take Juno', context(chess, voice))).toEqual({ kind: 'move', from: 'e4', to: 'd5' });
    expect(interpretUtterance('take Juno', context(chess, voice, 'e4'))).toEqual({ kind: 'move', from: 'e4', to: 'd5' });
  });
});

describe('moveVoiceNames', () => {
  const agrees = (chess: Chess, voice: ReturnType<typeof startingVoiceState>) => {
    const occupied = chess.board().flat().filter(Boolean).map((c) => `${c!.color}${c!.square}`).sort();
    const named = (['w', 'b'] as const).flatMap((c) => Object.keys(voice.names[c]).map((sq) => `${c}${sq}`)).sort();
    expect(named).toEqual(occupied);
  };

  it('follows captures, castling, en passant and promotion', () => {
    const castled = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
    agrees(castled.chess, castled.voice);
    expect(castled.voice.names.w.g1.name).toBe('Apollo');
    expect(castled.voice.names.w.f1.name).toBe('Pegasus');

    const passant = play(['e4', 'a6', 'e5', 'd5', 'exd6']);
    agrees(passant.chess, passant.voice);
    expect(passant.voice.lastLine).toBe('Vega captured Juno!');

    const promoted = play(['a4', 'b5', 'axb5', 'a6', 'bxa6', 'Bb7', 'axb7', 'h6', 'bxa8=Q']);
    agrees(promoted.chess, promoted.voice);
    expect(promoted.voice.names.w.a8.name).toBe('Buzz');
  });

  it('stays in step with the board through random games', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let g = 0; g < 6; g++) {
      const chess = new Chess();
      let voice = startingVoiceState('english');
      for (let i = 0; i < 120 && !chess.isGameOver(); i++) {
        const moves = chess.moves();
        voice = moveVoiceNames(voice, chess.move(moves[Math.floor(rand() * moves.length)]));
        agrees(chess, voice);
      }
    }
  });
});

describe('custom names', () => {
  const base = startingVoiceState('cosmic');

  it('answers to whatever the recogniser wrote down', () => {
    const res = renamePiece(base, 'w', 'b1', 'Konstantin', ['Constant tin', 'no', 'two']);
    if (res.status !== 'ok') throw new Error('refused');
    expect(res.voice.names.w.b1).toEqual({ name: 'Konstantin', heard: ['constant tin'] });
    expect(interpretUtterance('constant tin 1', context(new Chess(), res.voice))).toEqual({ kind: 'move', from: 'b1', to: 'a3' });
    expect(base.names.w.b1.name).toBe('Meteor');
  });

  it('refuses names the game could not tell apart or would mistake for a command', () => {
    for (const bad of ['Titun', 'two', 'No', 'x', '<b>hi</b>', 'a'.repeat(30), 42]) {
      expect([bad, renamePiece(base, 'w', 'e1', bad, []).status]).toEqual([bad, 'refused']);
    }
    expect(TOO_ALIKE).toBeGreaterThan(0.7);
  });

  it('deals friends out without breaking on odd names', () => {
    const v = dealInFriends(startingVoiceState('friends'), { w: 'Paulji', b: 'Blessing 🔥' }, ['Titan', 'Harriet', '123', 'Dimitri']);
    expect(v.names.w.e1.name).toBe('Paulji');
    expect(v.names.b.e8.name).toBe('Blessing');
    expect(v.names.b.d8.name).toBe('Harriet');
    expect(Object.values(v.names.b).some((p) => p.name === 'Dimitri')).toBe(true);
    expect(Object.values(v.names.w).filter((p) => p.name === 'Titan')).toHaveLength(1);
  });
});
