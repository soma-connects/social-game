import { describe, expect, it } from 'vitest';
import type { AiMasterState, Player } from '@/lib/types';
import { darkInk, INKS, makeSprings, MOODS, perform, toneOf, type Mood, type Rig } from './moods';
import { aside, beatOf, hostScene, moodOf, type Here } from './scene';

const numbers = (r: Rig): number[] => Object.values(r).flatMap((x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? numbers(x as unknown as Rig) : []));

describe('his performances', () => {
  it('never ask for a pose that cannot be drawn', () => {
    for (const mood of MOODS)
      for (const t of [0, 0.05, 0.4, 1, 2.2, 5, 20, 600])
        for (const talk of [0, 1])
          for (const hurry of [0, 1]) {
            // The sign on his face may go round for as long as it likes.
            const { turn, ...pose } = perform(mood, { t, T: t + 3, talk, loud: talk * 0.8, hurry });
            expect(Number.isFinite(turn)).toBe(true);
            for (const x of numbers(pose as Rig)) expect(Number.isFinite(x) && Math.abs(x) < 20, `${mood} at ${t}: ${x}`).toBe(true);
          }
  });

  it('are told apart by the face alone, without the colour', () => {
    const face = (mood: Mood) => {
      const r = perform(mood, { t: 1.2, T: 1.2, talk: 0, loud: 0, hurry: 0 });
      return [r.openL, r.openR, r.lidL, r.lidR, r.slL, r.slR, r.lowL, r.gx, r.gy, r.browL, r.browR, r.slantL, r.slantR, r.mw, r.mo, r.ms, r.mk, r.teeth, r.signed].map((x) => x.toFixed(2)).join();
    };
    expect(new Set(MOODS.map(face)).size).toBe(MOODS.length);
  });

  it('settle where they mean to, however slowly a phone draws', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 12, 0.25]) {
      const springs = makeSprings(), still = { t: 3, T: 3, talk: 0, loud: 0, hurry: 0 };
      springs.follow(perform('calm', still), dt);
      const to = perform('furious', still);
      let now = springs.now;
      for (let s = 0; s < 4; s += dt) now = springs.follow(to, dt);
      expect(now.pitch).toBeCloseTo(to.pitch, 2);
      expect(now.R.y).toBeCloseTo(to.R.y, 2);
      expect(now.red).toBeCloseTo(to.red, 2);
    }
  });

  it('burn when he is dark, and stay colours', () => {
    expect(darkInk(INKS.cyan)[0]).toBeGreaterThan(darkInk(INKS.cyan)[2]);
    for (const mood of MOODS) for (const being of ['showman', 'overlord'] as const) for (const x of toneOf(mood, being)) expect(x >= 0 && x <= 1.0001, `${mood} ${being} ${x}`).toBe(true);
  });
});

const here = (over: Partial<Here> = {}): Here => ({ settled: false, busy: null, hurry: 0, ...over });
const state = (over: Partial<AiMasterState> = {}) =>
  ({ round: 2, phase: 'announcing', targetId: 'a', challenge: 'Say something', hostLine: 'You there.', favorId: 'b', grudgeId: 'c', votes: {}, ...over }) as unknown as AiMasterState;
const feels = (over: Partial<AiMasterState>, at: Partial<Here> = {}, out = false) => moodOf(state(over), out, here(at)).mood;

describe('what he makes of a round', () => {
  it('greets the room before there is one', () => expect(moodOf(null, false, here())).toEqual({ mood: 'hello', about: null }));

  it('calls people out by how he feels about them, and then listens', () => {
    expect(feels({ targetId: 'a' })).toBe('calling');
    expect(feels({ targetId: 'b' })).toBe('teasing');
    expect(feels({ targetId: 'c' })).toBe('hunting');
    expect(feels({ targetId: 'c' }, { settled: true })).toBe('listening');
  });

  it('thinks it over, and waits for the votes', () => {
    expect(feels({}, { busy: 'judging' })).toBe('judging');
    expect(feels({}, { busy: 'writing' })).toBe('plotting');
    expect(feels({ phase: 'voting' })).toBe('judging');
    expect(feels({ phase: 'voting' }, { settled: true })).toBe('waiting');
  });

  it('takes the end of it personally', () => {
    const end = (targetId: string, over: Partial<AiMasterState>, out = false) => feels({ phase: 'verdict', targetId, ...over }, { settled: true }, out);
    expect(end('a', { passed: true })).toBe('impressed');
    expect(end('b', { passed: true })).toBe('delighted');
    expect(end('c', { passed: true })).toBe('grudging');
    expect(end('a', { passed: false })).toBe('gloating');
    expect(end('b', { passed: false })).toBe('sulking');
    expect(end('a', { passed: false }, true)).toBe('farewell');
    expect(end('a', { outcome: 'dodged' })).toBe('furious');
    expect(end('b', { outcome: 'dodged' })).toBe('bored');
    expect(end('a', { outcome: 'skipped' })).toBe('greedy');
  });

  it('answers back in the mood he picked, only while that is what he is saying', () => {
    const chat = { playerId: 'b', playerName: 'Leo', said: 'Is that all?', line: 'Careful.', mood: 'offended' as const };
    const talking = state({ phase: 'verdict', passed: true, chat, hostLine: 'Careful.' });
    expect(moodOf(talking, false, here())).toEqual(expect.objectContaining({ mood: 'offended', about: 'b' }));
    expect(moodOf(talking, false, here({ settled: true })).mood).toBe('impressed');
    expect(aside({ ...talking, hostLine: 'Next!' })).toBeNull();
  });

  it('starts his performance over with every new line, and with nothing else', () => {
    expect(beatOf(state())).toBe(beatOf(state({ deadline: 5 })));
    expect(beatOf(state())).not.toBe(beatOf(state({ hostLine: 'Another.' })));
    expect(beatOf(state())).not.toBe(beatOf(state({ round: 3 })));
  });
});

describe('what the stage is told', () => {
  const player = (id: string, over: Partial<Player> = {}) => ({ id, name: id.toUpperCase(), avatar: 'av1', score: 0, lives: 3, ...over }) as unknown as Player;
  const players = [player('a'), player('b'), player('c', { lives: 1 })];

  it('has everybody on a ship, marked by how he feels about them', () => {
    const scene = hostScene({ players, aiMasterState: state({ being: 'overlord' }) }, 'b', here());
    expect(scene.being).toBe('overlord');
    expect(scene.seats.map((s) => [s.lives, s.mine, s.mark, s.out])).toEqual([[3, false, null, false], [3, true, 'pet', false], [1, false, 'marked', false]]);
    expect(scene.onSpot).toBe('a');
    expect(scene.gone).toBeNull();
  });

  it('is the showman in a match that began before he had a dark side', () => {
    expect(hostScene({ players, aiMasterState: state() }, null, here()).being).toBe('showman');
    expect(hostScene({ players, aiMasterState: null }, null, here()).seats).toHaveLength(3);
  });

  it('throws out whoever lost their last heart, and lets a dodger run', () => {
    const lost = [player('a', { lives: 0, eliminated: true }), players[1], players[2]];
    expect(hostScene({ players: lost, aiMasterState: state({ phase: 'verdict', passed: false, outcome: 'bombed' }) }, null, here()).gone).toBe('thrown');
    expect(hostScene({ players, aiMasterState: state({ phase: 'verdict', outcome: 'dodged' }) }, null, here()).gone).toBe('ran');
    expect(hostScene({ players, aiMasterState: state({ phase: 'verdict', passed: true, outcome: 'survived' }) }, null, here()).gone).toBeNull();
  });
});
