import { describe, expect, it } from 'vitest';
import { AVATARS } from '@/lib/gameContent';
import type { BoardEvent, Player, RoomState } from '@/lib/types';
import { colorsOf, isNews, justBefore, openingOf, outcomeOf, spread, storyOf, titleOf, toPicture } from './picture';

const NAMES = ['Ada', 'Bola', 'Chidi', 'Efe', 'Danfo', 'Tunde'];
const player = (i: number, more: Partial<Player> = {}): Player => ({ id: `p${i}`, name: NAMES[i], avatar: AVATARS[i], score: 0, isHost: i === 0, boardPosition: 0, inventory: [], ...more }) as Player;
const room = (more: Partial<RoomState> = {}): RoomState => ({ roomId: 'NJA-TEST', phase: 'roadmap_turn', theme: 'space', activePlayerIndex: 0, players: [0, 1, 2].map((i) => player(i)), events: [], ...more }) as RoomState;
const event = (more: Partial<BoardEvent>): BoardEvent => ({ id: 'e1', kind: 'asteroid', playerId: 'p0', playerName: 'Ada', banner: '', message: '', at: 1000, ...more }) as BoardEvent;
const see = (r: RoomState, view: 'turn' | 'all' = 'turn') => toPicture(r, r.players[r.activePlayerIndex].id, 'p0', view, false);

describe('ship colours', () => {
  it('differ even when everybody picks the same avatar', () => {
    const colors = colorsOf([0, 1, 2, 3, 4, 5].map((i) => player(i, { avatar: AVATARS[0] })));
    expect(new Set(Object.values(colors)).size).toBe(6);
    expect(colors.p0).toBe(AVATARS[0].color.toUpperCase());
  });
  it('do not take a colour that somebody else brought', () => {
    const colors = colorsOf([player(0, { avatar: AVATARS[0] }), player(1, { avatar: AVATARS[0] }), player(2, { avatar: AVATARS[1] })]);
    expect(colors.p2).toBe(AVATARS[1].color.toUpperCase());
    expect(new Set(Object.values(colors)).size).toBe(3);
  });
});

describe('faces on the line', () => {
  it('stay in order, apart from each other and between the ends', () => {
    for (const at of [[0, 0, 0, 0, 0, 0], [100, 100, 100, 100, 100, 100], [50, 51, 49, 50, 100, 0], [98, 99, 100, 3, 2, 1]]) {
      const out = spread(at, 7.5), order = at.map((_, i) => i).sort((a, b) => at[a] - at[b] || a - b);
      out.forEach((x) => expect(x >= 0 && x <= 100).toBe(true));
      order.slice(1).forEach((who, i) => expect(out[who] - out[order[i]]).toBeGreaterThanOrEqual(7.499));
    }
  });
  it('leave faces alone that have room enough', () => expect(spread([10, 60, 35], 7.5)).toEqual([10, 60, 35]));
});

describe('what there is to watch', () => {
  const calm = room();
  it('is nothing when only the view, the clock or the points changed', () => {
    expect(isNews(see(calm), see(calm, 'all'))).toBe(false);
    expect(isNews(see(calm), see(room({ rollDeadline: 5, players: calm.players.map((p) => ({ ...p, score: 90 })) })))).toBe(false);
    expect(isNews(see(calm), see(room({ activePlayerIndex: 1 })))).toBe(false);
  });
  it('is a roll, an event, or anybody who stands somewhere else', () => {
    expect(isNews(see(calm), see(room({ lastMove: { playerId: 'p0', playerName: 'Ada', base: 4, heat: 0, slipstream: 0, total: 4, at: 7 } })))).toBe(true);
    expect(isNews(see(calm), see(room({ boardEvent: event({ kind: 'shield_up' }) })))).toBe(true);
    expect(isNews(see(calm), see(room({ players: [player(0, { boardPosition: 24 }), player(1), player(2)] })))).toBe(true);
  });
  it('is not the event going away again', () => expect(isNews(see(room({ boardEvent: event({}) })), see(calm))).toBe(false));
});

describe('a board that has only just opened', () => {
  const thrown = event({ banner: '💥 DARE FAILED!', fromNode: 3, toNode: 26 });
  const after = room({ boardEvent: thrown, players: [player(0, { boardPosition: 26 }), player(1), player(2)] });
  it('starts from the moment before what brought the room back to it', () => {
    expect(justBefore(see(after), thrown, 3000)?.pieces[0].at).toBe(3);
    expect(openingOf(see(after), see(after), thrown, 3000)?.pieces[0].at).toBe(3);
  });
  it('does not dig up old news', () => expect(openingOf(see(after), see(after), thrown, 1000 + 60_000)).toBeNull());
  it('still shows a roll that was thrown while it was loading', () => {
    const first = see(room()), now = see(room({ players: [player(0, { boardPosition: 24 }), player(1), player(2)], lastMove: { playerId: 'p0', playerName: 'Ada', base: 1, heat: 0, slipstream: 0, total: 1, at: 2000 } }));
    expect(openingOf(first, now, null, 3000)?.pieces[0].at).toBe(0);
    expect(openingOf(first, now, null, 60_000)).toBeNull();
  });
});

describe('what is said about it', () => {
  it('counts the spaces of an asteroid from its banner, because the event starts at the dice', () => {
    const hit = event({ banner: '💥 ASTEROID STRIKE! PUSHED BACK 3 SPACES!', fromNode: 0, toNode: 24 });
    expect(storyOf(hit, 'p0')).toBe('You fall back 3 spaces.');
    expect(storyOf(hit, 'p1')).toBe('Ada falls back 3 spaces.');
  });
  it('knows a failed dare and a lost debate from an asteroid', () => {
    const dare = event({ banner: '💥 DARE FAILED!', fromNode: 3, toNode: 26 });
    expect(titleOf(dare)).toBe('Dare failed!');
    expect(storyOf(dare, 'p1')).toMatch(/^Ada goes back \d+ spaces and misses the next roll\.$/);
    expect(titleOf(event({ banner: '🚨 SUDDEN DEATH LOST!' }))).toBe('Lost the debate!');
  });
  it('tells a buried mine from a bomb', () => {
    expect(storyOf(event({ kind: 'bomb', fromNode: 14, toNode: 0 }), 'p0')).toBe('You lose a life and start again.');
    expect(storyOf(event({ kind: 'bomb', playerId: 'p1', playerName: 'Bola', targetPlayerId: 'p0', targetPlayerName: 'Ada', coins: -40 }), 'p0')).toBe('You lose 40 coins.');
  });
});

describe('what became of a dare or a duel', () => {
  const dare = event({ kind: 'dare' }), duel = event({ kind: 'duel' });
  const news = (text: string) => ({ id: text, text, timestamp: '', type: 'system' }) as RoomState['events'][number];
  const debate = (votes: Record<string, 1 | 2>) => ({ player1Id: 'p0', player2Id: 'p1', topic: '', side1: '', side2: '', phase: 'reveal', votes }) as RoomState['debateState'];
  it('celebrates the newest dare only when it was passed', () => {
    const passed = '🎉 Ada PASSED the dare (+100 pts)';
    expect(outcomeOf(room({ events: [news(passed), news('🎤 Bola dares Ada!')] }), dare, 'p0')).toEqual({ title: 'Dare passed!', story: '100 points for you.' });
    expect(outcomeOf(room({ events: [news('⏳ Nobody judged Ada dare'), news('🎤 Bola dares Ada!'), news(passed)] }), dare, 'p1')?.title).toBe('Dare over!');
  });
  it('says why nothing happens in a room with strangers', () => expect(outcomeOf(room({ isPublic: true }), dare, 'p0')?.story).toMatch(/open room/));
  it('names the winner of a duel, or nobody', () => {
    expect(outcomeOf(room({ debateState: debate({ p2: 1 }) }), duel, 'p0')?.story).toBe('You won the argument.');
    expect(outcomeOf(room({ debateState: debate({ p2: 2 }) }), duel, 'p0')?.story).toBe('Bola won the argument.');
    expect(outcomeOf(room({ debateState: debate({}) }), duel, 'p0')?.story).toBe('Nobody won the argument.');
    expect(outcomeOf(room(), duel, 'p0')?.story).toBe('Nobody won the argument.');
  });
  it('says so when somebody talked their way out of a minefield, and never about a later hit', () => {
    const won = room({ debateState: { ...debate({ p2: 1 }), source: 'trap', revealedAt: 5000 } as RoomState['debateState'] }), hit = event({ at: 1000 });
    expect(outcomeOf(won, hit, 'p0')).toEqual({ title: 'Debate won!', story: 'You talked your way out of it, so no more spaces are lost.' });
    expect(outcomeOf(won, hit, 'p1')?.story).toBe('Ada talked their way out of it, so no more spaces are lost.');
    expect(outcomeOf(won, event({ at: 5000, banner: '🚨 SUDDEN DEATH LOST!' }), 'p0')).toBeNull();
    expect(outcomeOf(won, event({ at: 9000 }), 'p0')).toBeNull();
  });
  it('leaves everything else to speak for itself', () => expect(outcomeOf(room(), event({}), 'p0')).toBeNull());
});
