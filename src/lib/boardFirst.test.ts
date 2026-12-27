import { describe, expect, it } from 'vitest';
import { isBoardPhase, leftTooSoon, stillOnBoard } from './boardFirst';
import type { RoomState } from './types';

const room = (more: Partial<RoomState>): RoomState => ({ roomId: 'NJA-TEST', phase: 'roadmap_turn', players: [], lastMove: null, boardEvent: null, ...more }) as RoomState;
const move = (at: number) => ({ playerId: 'p0', playerName: 'Ada', base: 4, heat: 0, slipstream: 0, total: 4, at });

describe('the board goes first', () => {
  it('when a roll starts a debate, a dare or the fireworks in the same answer', () => {
    for (const phase of ['debate', 'peer_dare', 'game_over'] as const) {
      expect(leftTooSoon(room({}), room({ phase, lastMove: move(5) }))).toBe(true);
      expect(leftTooSoon(room({ phase: 'branch_choice', lastMove: move(5) }), room({ phase, lastMove: move(5), boardEvent: { id: 'e1' } as RoomState['boardEvent'] }))).toBe(true);
    }
  });
  it('but not when nothing happened on it, as when the last rival leaves', () => {
    expect(leftTooSoon(room({ lastMove: move(5) }), room({ phase: 'game_over', lastMove: move(5) }))).toBe(false);
  });
  it('nor for the next round, another room, or somebody who only just came in', () => {
    expect(leftTooSoon(room({}), room({ phase: 'pitch_bird', lastMove: move(5) }))).toBe(false);
    expect(leftTooSoon(room({}), room({ roomId: 'NJA-ELSE', phase: 'debate', lastMove: move(5) }))).toBe(false);
    expect(leftTooSoon(null, room({ phase: 'debate', lastMove: move(5) }))).toBe(false);
    expect(leftTooSoon(room({ phase: 'debate' }), room({ phase: 'debate', lastMove: move(5) }))).toBe(false);
  });
  it('and nobody is told what is waiting', () => {
    const held = stillOnBoard(room({ phase: 'peer_dare', currentDare: { dareText: 'Sing', targetPlayerId: 'p0', challengerPlayerId: 'p1' }, lastMove: move(5) }));
    expect(held).toMatchObject({ phase: 'roadmap_turn', currentDare: null, lastMove: { at: 5 } });
  });
  it('stays up behind a dare', () => expect(['roadmap_turn', 'branch_choice', 'peer_dare', 'debate', 'lobby'].map((p) => isBoardPhase(p as RoomState['phase']))).toEqual([true, true, true, false, false]));
});
