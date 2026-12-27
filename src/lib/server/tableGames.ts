import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { RoomState } from '../types';
import { BotLevel, RuleError, SLOW_TURN_MS, TableSeat, fillSeats } from '../table/tableTypes';
import { CARDS, MOST_SEATS as MOST_WHOT, WhotMatch, applyMove, goToMarket, nextHand, pickMove, playCard, startWhot, viewOf } from '../whot/whotRules';
import { MOST_SEATS as MOST_WORDS, Placed, TILES, WordsMatch, pass, playWord, startWords, swapTiles } from '../words/wordsRules';
import { pickWord } from '../words/wordsBot';
import { loadWords } from '../words/serverWords';
import { pushEvent, readTable, writeRoom } from './roomServer';
import { sealHand } from './seal';

/**
 * Whot and Words: the two games where nobody may see what the others hold.
 *
 * The pack, the bag and every hand live in the room's private document. The room document only
 * carries what lies on the table, and each player's own cards locked for that player. Both are
 * written in one step, so a move can never land in one of them and not in the other.
 */

/** Everything this file answers. The start actions are for the host; the route checks that. */
export const TABLE_ACTIONS = new Set(['whot_start_match', 'whot_play', 'whot_market', 'whot_next_hand', 'words_start_match', 'words_play', 'words_swap', 'words_pass', 'table_bot']);

/** A fair shuffle: every order is as likely as every other. */
function shuffled(n: number): number[] {
  const list = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });
const levelOf = (value: unknown): BotLevel => (value === 'easy' || value === 'hard' ? value : 'medium');
const whole = (value: unknown, low: number, high: number, otherwise: number) => (Number.isInteger(value) ? Math.max(low, Math.min(high, value as number)) : otherwise);

/** People who are here, and enough of the computer to have somebody to play against. */
function seatsFor(room: RoomState, bots: unknown, most: number): TableSeat[] {
  // Somebody sharing the host's phone has no screen of their own to hide cards on.
  const people = room.players.filter((p) => p.connected !== false && !p.isLocal);
  return fillSeats(people, Math.max(people.length < 2 ? 1 : 0, whole(bots, 0, most - 1, 0)), most);
}

type Tokens = Record<string, string>;

export async function applyTableAction(room: RoomState, action: string, body: Record<string, any>, tokens: Tokens): Promise<NextResponse> {
  const now = Date.now();
  try {
    if (action.endsWith('_start_match')) for (const player of room.players) delete player.latecomer;
    if (action === 'whot_start_match') {
      const seats = seatsFor(room, body.bots, MOST_WHOT);
      const match = startWhot(seats, shuffled(CARDS.length), { target: body.target === 1 ? 1 : 2, level: levelOf(body.level), now });
      Object.assign(room, { roomType: 'whot', phase: 'whot_match' });
      pushEvent(room, '🃏 Whot has started', 'system');
      return await saveWhot(room, tokens, match);
    }
    if (action === 'words_start_match') {
      const match = startWords(seatsFor(room, body.bots, MOST_WORDS), shuffled(TILES.length), { level: levelOf(body.level), now });
      Object.assign(room, { roomType: 'words', phase: 'words_match' });
      pushEvent(room, '🔤 Words has started', 'system');
      return await saveWords(room, tokens, match);
    }

    // Two taps, or two phones, can ask for the same thing. Only the first one still fits the table it saw.
    const state = room.phase === 'whot_match' ? room.whotState : room.phase === 'words_match' ? room.wordsState : null;
    if (!state) return refuse('There is no game on the table');
    if (body.seq !== undefined && body.seq !== state.seq) return refuse('The table has moved on', 409);

    const secrets = await readTable(room.roomId);
    if (room.phase === 'whot_match') {
      if (!secrets.whot) return refuse('This game was lost. Start another one.', 409);
      const match: WhotMatch = { state: room.whotState!, secret: secrets.whot };
      const seat = match.state.seats.findIndex((s) => s.playerId === body.callerId);
      if (action === 'whot_next_hand') {
        if (seat < 0 && body.callerId !== room.hostId) return refuse('You are watching this one', 403);
        nextHand(match, shuffled(CARDS.length), now);
      } else if (action === 'table_bot') {
        const refused = mayPlayFor(room, match.state, body.callerId, now);
        if (refused) return refused;
        const { turn } = match.state;
        // A person who was called away gets a fair, ordinary turn, whatever level the bots play at.
        applyMove(match, turn, pickMove(viewOf(match, turn), match.state.seats[turn].isAi ? match.state.level : 'medium'), now);
      } else {
        if (seat < 0) return refuse('You are watching this one', 403);
        if (action === 'whot_play') playCard(match, seat, Number(body.card), Number.isInteger(body.call) ? body.call : null, now);
        else if (action === 'whot_market') goToMarket(match, seat, now);
        else return refuse('That is not part of this game');
      }
      if (match.state.winner !== null) pushEvent(room, `🏆 ${match.state.seats[match.state.winner].name} won at Whot`, 'system');
      return await saveWhot(room, tokens, match);
    }

    if (!secrets.words) return refuse('This game was lost. Start another one.', 409);
    const match: WordsMatch = { state: room.wordsState!, secret: secrets.words };
    const seat = match.state.seats.findIndex((s) => s.playerId === body.callerId);
    if (action === 'words_play' || action === 'table_bot') await loadWords();
    if (action === 'table_bot') {
      const refused = mayPlayFor(room, match.state, body.callerId, now);
      if (refused) return refused;
      const { turn, board, bag } = match.state;
      const move = pickWord({ board, hand: match.secret.hands[turn], bag }, match.state.seats[turn].isAi ? match.state.level : 'medium');
      if (move.kind === 'word') playWord(match, turn, move.placed, now);
      else if (move.kind === 'swap') swapTiles(match, turn, move.ids, randomInt, now);
      else pass(match, turn, now);
    } else {
      if (seat < 0) return refuse('You are watching this one', 403);
      if (action === 'words_play') playWord(match, seat, placedFrom(body.placed), now);
      else if (action === 'words_swap') swapTiles(match, seat, numbers(body.ids), randomInt, now);
      else if (action === 'words_pass') pass(match, seat, now);
      else return refuse('That is not part of this game');
    }
    if (match.state.over) pushEvent(room, `🏆 ${match.state.seats[match.state.over.winner].name} won at Words`, 'system');
    return await saveWords(room, tokens, match);
  } catch (error) {
    if (error instanceof RuleError) return refuse(error.message);
    throw error;
  }
}

const numbers = (value: unknown): number[] => (Array.isArray(value) ? value.slice(0, 9).map(Number) : []);
const placedFrom = (value: unknown): Placed[] =>
  Array.isArray(value) ? value.slice(0, 9).map((p) => ({ square: Number(p?.square), tile: Number(p?.tile), ...(typeof p?.letter === 'string' ? { letter: p.letter.slice(0, 1).toLowerCase() } : {}) })) : [];

/**
 * Whether the computer may take this turn.
 *
 * It always may for its own seats and for somebody who has gone, but only when the host's browser
 * asks, so the same turn is not played by five phones. For somebody who is here and just slow,
 * anybody at the table may ask once enough time has gone by.
 */
function mayPlayFor(room: RoomState, state: { seats: TableSeat[]; turn: number; turnAt: number }, callerId: string, now: number): NextResponse | null {
  const seat = state.seats[state.turn];
  const person = room.players.find((p) => p.id === seat.playerId);
  if (seat.isAi || !person || person.connected === false) return callerId === room.hostId ? null : refuse('The host’s phone plays for the computer', 403);
  return now - state.turnAt >= SLOW_TURN_MS ? null : refuse('Give them a little longer', 409);
}

/** Locks each person's hand with their own key. */
function sealAll(roomId: string, seats: TableSeat[], hands: Record<string, number[]>, tokens: Tokens): Record<string, string> {
  return Object.fromEntries(seats.flatMap((s, i) => (!s.isAi && tokens[s.playerId] ? [[s.playerId, sealHand(roomId, tokens[s.playerId], hands[i])]] : [])));
}

async function saveWhot(room: RoomState, tokens: Tokens, { state, secret }: WhotMatch): Promise<NextResponse> {
  state.sealed = sealAll(room.roomId, state.seats, secret.hands, tokens);
  room.whotState = state;
  return NextResponse.json({ room: await writeRoom(room, { whot: secret }) });
}

async function saveWords(room: RoomState, tokens: Tokens, { state, secret }: WordsMatch): Promise<NextResponse> {
  state.sealed = sealAll(room.roomId, state.seats, secret.hands, tokens);
  room.wordsState = state;
  return NextResponse.json({ room: await writeRoom(room, { words: secret }) });
}
