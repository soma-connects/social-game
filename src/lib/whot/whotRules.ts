import { BotLevel, RuleError, TableSeat, nextSeat } from '../table/tableTypes';

/**
 * The referee for Whot. It knows the rules and nothing about screens.
 *
 * Taken from the two-player referee of the skill-games project and opened up to six players. It
 * never shuffles: it is handed a pack in some order. What everybody may see is kept apart from the
 * hands and the market, which only the server ever holds.
 */

export const SHAPES = ['circle', 'triangle', 'cross', 'square', 'star'] as const;
export const WILD = 5;
export const DEAL = 5;
export const MOST_SEATS = 6;
/** How many cards of the pile are shown. The rest lie under them. */
export const PILE_SHOWN = 7;

/** The Nigerian pack: 54 cards. Every card is known by its place in this list. */
const LONG = [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14];
const SHORT = [1, 2, 3, 5, 7, 10, 11, 13, 14];
const STAR = [1, 2, 3, 4, 5, 7, 8];
export const CARDS: readonly { shape: number; n: number }[] = [LONG, LONG, SHORT, SHORT, STAR]
  .flatMap((numbers, shape) => numbers.map((n) => ({ shape, n })))
  .concat(Array.from({ length: 5 }, () => ({ shape: WILD, n: 20 })));

const HOLD_ON = 1;
const PICK_TWO = 2;
const SUSPENSION = 8;
const GENERAL_MARKET = 14;
/** A card with no special power: a hand opens on one of these. */
export const isPlain = (id: number) => ![HOLD_ON, PICK_TWO, SUSPENSION, GENERAL_MARKET, 20].includes(CARDS[id].n);
/** Stars count double. */
export const worth = (id: number) => CARDS[id].n * (CARDS[id].shape === 4 ? 2 : 1);
export const total = (hand: number[]) => hand.reduce((sum, id) => sum + worth(id), 0);
export const cardName = (id: number) => (CARDS[id].shape === WILD ? 'Whot 20' : `${SHAPES[CARDS[id].shape]} ${CARDS[id].n}`);

export interface WhotEvent {
  kind: 'deal' | 'card' | 'market';
  seat: number;
  card: number | null;
  /** The shape a Whot card asked for. */
  call: number | null;
  /** The same player goes again. */
  again: boolean;
  /** Who took cards from the market, and how many. */
  drew: { seat: number; n: number }[];
}

/** What everybody in the room may see. */
export interface WhotState {
  seats: TableSeat[];
  level: BotLevel;
  /** Hands to win, and how many each seat has won. */
  target: number;
  wins: number[];
  /** Which hand this is, from 1, and who started it. */
  hand: number;
  starter: number;
  counts: number[];
  /** The top of the pile, oldest first. */
  pile: number[];
  market: number;
  turn: number;
  /** When this turn began. */
  turnAt: number;
  call: number | null;
  /** Cards the next player has to take, unless they answer with a two. */
  pick: number;
  /** How the hand ended. Everybody turns their cards over. */
  over: { winner: number; why: 'checkup' | 'count'; totals: number[]; hands: Record<string, number[]> } | null;
  winner: number | null;
  last: WhotEvent;
  line: string;
  seq: number;
  /** Everybody's own cards, each locked with that player's key. */
  sealed: Record<string, string>;
}

/** What only the server knows. Hands are kept by seat number. */
export interface WhotSecret {
  hands: Record<string, number[]>;
  market: number[];
  pile: number[];
}

export interface WhotMatch {
  state: WhotState;
  secret: WhotSecret;
}

export function startWhot(seats: TableSeat[], pack: number[], options: { target: number; level: BotLevel; now: number }): WhotMatch {
  const match: WhotMatch = {
    state: {
      seats,
      level: options.level,
      target: options.target,
      wins: seats.map(() => 0),
      hand: 0,
      starter: 0,
      counts: [],
      pile: [],
      market: 0,
      turn: 0,
      turnAt: options.now,
      call: null,
      pick: 0,
      over: null,
      winner: null,
      last: { kind: 'deal', seat: 0, card: null, call: null, again: false, drew: [] },
      line: '',
      seq: 0,
      sealed: {},
    },
    secret: { hands: {}, market: [], pile: [] },
  };
  deal(match, 0, pack, options.now);
  return match;
}

function deal({ state, secret }: WhotMatch, starter: number, pack: number[], now: number): void {
  if (pack.length !== CARDS.length || new Set(pack).size !== CARDS.length || pack.some((id) => !CARDS[id])) throw new RuleError('That is not a full pack.');
  const market = [...pack];
  secret.hands = Object.fromEntries(state.seats.map((_, seat) => [seat, [] as number[]]));
  for (let i = 0; i < DEAL; i += 1) for (let k = 0; k < state.seats.length; k += 1) secret.hands[nextSeat(starter, state.seats.length, k)].push(market.pop()!);
  let open = market.length - 1;
  while (!isPlain(market[open])) open -= 1;
  secret.pile = market.splice(open, 1);
  secret.market = market;
  Object.assign(state, { hand: state.hand + 1, starter, turn: starter, turnAt: now, call: null, pick: 0, over: null });
  state.last = { kind: 'deal', seat: starter, card: null, call: null, again: false, drew: [] };
  state.line = `${state.seats[starter].name} ${state.hand === 1 ? 'goes first' : 'starts this hand'}.`;
  publish({ state, secret });
}

/** Copies what may be seen into the public half. */
function publish({ state, secret }: WhotMatch): void {
  state.counts = state.seats.map((_, seat) => secret.hands[seat].length);
  state.pile = secret.pile.slice(-PILE_SHOWN);
  state.market = secret.market.length;
  state.seq += 1;
}

/** Whether this card may go on the pile now. */
export function fits(id: number, table: Pick<WhotState, 'pile' | 'call' | 'pick'>): boolean {
  const c = CARDS[id];
  const top = CARDS[table.pile[table.pile.length - 1]];
  // Only a two answers a pick two.
  if (table.pick) return c.n === PICK_TWO;
  if (c.shape === WILD) return true;
  return table.call !== null ? c.shape === table.call : c.shape === top.shape || c.n === top.n;
}

/** Takes cards from the market. If it runs dry, the hand is counted. */
function take(match: WhotMatch, seat: number, want: number): number {
  const { secret } = match;
  let n = 0;
  for (; n < want && secret.market.length; n += 1) secret.hands[seat].push(secret.market.pop()!);
  return n;
}

function check({ state }: WhotMatch, seat: number): void {
  if (state.winner !== null) throw new RuleError('This match is over.');
  if (state.over) throw new RuleError('This hand is over.');
  if (state.turn !== seat) throw new RuleError('It is not your turn.');
}

export function playCard(match: WhotMatch, seat: number, id: number, call: number | null, now: number): void {
  const { state, secret } = match;
  check(match, seat);
  const hand = secret.hands[seat];
  const at = hand.indexOf(id);
  if (at < 0) throw new RuleError('That card is not in your hand.');
  if (!fits(id, state)) throw new RuleError('That card does not match.');
  const { shape, n } = CARDS[id];
  const last = hand.length === 1;
  if (shape === WILD && !last && !SHAPES[call ?? -1]) throw new RuleError('Ask for a shape.');

  hand.splice(at, 1);
  secret.pile.push(id);
  state.call = shape === WILD && !last ? call : null;
  const name = state.seats[seat].name;
  const seats = state.seats.length;
  const event: WhotEvent = { kind: 'card', seat, card: id, call: state.call, again: false, drew: [] };
  state.last = event;

  // You may finish on any card.
  if (last) {
    state.line = `${name} played the last card.`;
    return finish(match, seat, 'checkup');
  }

  let by = 1;
  state.line = `${name} played ${cardName(id)}.`;
  if (n === HOLD_ON) {
    by = 0;
    state.line = `Hold on. ${name} plays again.`;
  } else if (n === PICK_TWO) {
    state.pick += 2;
    state.line = `${name} played a two. ${state.seats[nextSeat(seat, seats)].name} takes ${state.pick} or answers with a two.`;
  } else if (n === SUSPENSION) {
    by = 2;
    state.line = `Suspension. ${state.seats[nextSeat(seat, seats)].name} misses a turn.`;
  } else if (n === GENERAL_MARKET) {
    by = 0;
    let dry = false;
    for (let k = 1; k < seats; k += 1) {
      const other = nextSeat(seat, seats, k);
      const drew = take(match, other, 1);
      if (drew) event.drew.push({ seat: other, n: drew });
      else dry = true;
    }
    state.line = `General market. Everybody else takes a card.`;
    if (dry) return count(match);
  } else if (shape === WILD) state.line = `${name} asks for a ${SHAPES[call!]}.`;

  state.turn = nextSeat(seat, seats, by);
  event.again = state.turn === seat;
  state.turnAt = now;
  publish(match);
}

export function goToMarket(match: WhotMatch, seat: number, now: number): void {
  const { state } = match;
  check(match, seat);
  const want = state.pick || 1;
  const n = take(match, seat, want);
  const forced = state.pick > 0;
  state.pick = 0;
  state.last = { kind: 'market', seat, card: null, call: state.call, again: false, drew: n ? [{ seat, n }] : [] };
  state.line = forced ? `${state.seats[seat].name} takes ${n} cards.` : `${state.seats[seat].name} went to the market.`;
  if (n < want) return count(match);
  state.turn = nextSeat(seat, state.seats.length);
  state.turnAt = now;
  publish(match);
}

/** The market is empty: the lowest hand wins. If level, fewer cards; if still level, whoever started last. */
function count(match: WhotMatch): void {
  const { state, secret } = match;
  const seats = state.seats.length;
  const [best] = state.seats
    .map((_, seat) => ({ seat, sum: total(secret.hands[seat]), cards: secret.hands[seat].length, late: (seat - state.starter + seats) % seats }))
    .sort((a, b) => a.sum - b.sum || a.cards - b.cards || b.late - a.late);
  finish(match, best.seat, 'count');
}

function finish(match: WhotMatch, winner: number, why: 'checkup' | 'count'): void {
  const { state, secret } = match;
  state.wins[winner] += 1;
  state.pick = 0;
  state.over = { winner, why, totals: state.seats.map((_, seat) => total(secret.hands[seat])), hands: structuredClone(secret.hands) };
  if (state.wins[winner] >= state.target) state.winner = winner;
  const name = state.seats[winner].name;
  state.line = why === 'checkup' ? `Check up! ${name} is out of cards.` : `The market is empty. ${name} holds the least.`;
  publish(match);
}

/** Deals again. Whoever sits after the winner starts. */
export function nextHand(match: WhotMatch, pack: number[], now: number): void {
  const { state } = match;
  if (state.winner !== null || !state.over) throw new RuleError('There is no hand to deal.');
  deal(match, nextSeat(state.over.winner, state.seats.length), pack, now);
}

// ── The computer player ─────────────────────────────────────────────────────

/** Everything one player is allowed to know. The computer is only ever given this. */
export interface WhotView {
  seat: number;
  hand: number[];
  counts: number[];
  pile: number[];
  call: number | null;
  pick: number;
  market: number;
  starter: number;
}

export const viewOf = ({ state, secret }: WhotMatch, seat: number): WhotView => ({
  seat,
  hand: [...secret.hands[seat]],
  counts: [...state.counts],
  pile: [...secret.pile],
  call: state.call,
  pick: state.pick,
  market: state.market,
  starter: state.starter,
});

export type WhotMove = { card: number; call: number | null } | 'market';

const mostHeld = (hand: number[]) => {
  const n = [0, 0, 0, 0, 0];
  for (const id of hand) if (CARDS[id].shape !== WILD) n[CARDS[id].shape] += 1;
  return n.indexOf(Math.max(...n));
};
const action = (id: number, hand: number[]): WhotMove => ({ card: id, call: CARDS[id].shape === WILD ? mostHeld(hand.filter((x) => x !== id)) : null });

/** Quick judgement: keep cards that match each other, save the Whot card, attack when the next player is nearly out. */
function quick(hand: number[], options: number[], next: number, random: () => number): WhotMove {
  if (!options.length) return 'market';
  const shapes = [0, 0, 0, 0, 0, 0];
  const numbers = Array<number>(21).fill(0);
  for (const id of hand) {
    shapes[CARDS[id].shape] += 1;
    numbers[CARDS[id].n] += 1;
  }
  let [best, top] = [options[0], -Infinity];
  for (const id of options) {
    const c = CARDS[id];
    const same = shapes[c.shape] + numbers[c.n] - 2;
    let score = same * 2 + worth(id) * 0.08 + random();
    if (c.shape === WILD) score = next < 3 ? 3 : -4;
    if (c.n === HOLD_ON || c.n === SUSPENSION || c.n === GENERAL_MARKET) score += same ? 5 : -2;
    if (c.n === PICK_TWO) score += next < 4 ? 9 : 1;
    if (score > top) [top, best] = [score, id];
  }
  return action(best, hand);
}

/** Deals the cards nobody has shown at random, in a way that fits everything this player knows. */
function imagine(v: WhotView, random: () => number): WhotMatch {
  const known = new Set([...v.hand, ...v.pile]);
  const rest = CARDS.map((_, id) => id).filter((id) => !known.has(id));
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const hands = Object.fromEntries(v.counts.map((n, seat) => [seat, seat === v.seat ? [...v.hand] : rest.splice(0, n)]));
  const state = {
    seats: v.counts.map((_, i) => ({ playerId: String(i), name: '', isAi: true })),
    level: 'medium',
    target: 1,
    wins: v.counts.map(() => 0),
    hand: 1,
    starter: v.starter,
    turn: v.seat,
    turnAt: 0,
    call: v.call,
    pick: v.pick,
    over: null,
    winner: null,
    line: '',
    seq: 0,
    sealed: {},
  } as unknown as WhotState;
  const match = { state, secret: { hands, market: rest, pile: [...v.pile] } };
  publish(match);
  return match;
}

const copy = ({ state, secret }: WhotMatch): WhotMatch => ({
  state: { ...state, counts: [...state.counts], wins: [...state.wins], pile: [...state.pile] },
  secret: { hands: Object.fromEntries(Object.entries(secret.hands).map(([k, h]) => [k, [...h]])), market: [...secret.market], pile: [...secret.pile] },
});

const optionsOf = (hand: number[], table: Pick<WhotState, 'pile' | 'call' | 'pick'>) => hand.filter((id) => fits(id, table));

/** Plays every choice out many times against hands it has to guess, and keeps the one that wins most. */
function deep(v: WhotView, options: number[], random: () => number, tries = 90): WhotMove {
  const moves: WhotMove[] = ['market'];
  let asked = false;
  for (const id of options) {
    if (CARDS[id].shape !== WILD) moves.push({ card: id, call: null });
    else if (!asked) {
      asked = true;
      for (const call of new Set(v.hand.filter((x) => CARDS[x].shape !== WILD).map((x) => CARDS[x].shape))) moves.push({ card: id, call });
    }
  }
  // Holding nothing but Whot cards.
  if (moves.length === 1) return action(options[0], v.hand);
  const score = moves.map(() => 0);
  for (let t = 0; t < tries; t += 1) {
    const world = imagine(v, random);
    moves.forEach((move, i) => {
      const g = copy(world);
      applyMove(g, v.seat, move, 0);
      while (!g.state.over) {
        const { turn } = g.state;
        const hand = g.secret.hands[turn];
        applyMove(g, turn, quick(hand, optionsOf(hand, g.state), g.state.counts[nextSeat(turn, g.state.counts.length)], random), 0);
      }
      if (g.state.over.winner === v.seat) score[i] += 1;
    });
  }
  return moves[score.indexOf(Math.max(...score))];
}

export function applyMove(match: WhotMatch, seat: number, move: WhotMove, now: number): void {
  if (move === 'market') goToMarket(match, seat, now);
  else playCard(match, seat, move.card, move.call, now);
}

export function pickMove(v: WhotView, level: BotLevel, random: () => number = Math.random): WhotMove {
  const options = optionsOf(v.hand, v);
  if (!options.length) return 'market';
  if (v.hand.length === 1) return { card: options[0], call: null };
  if (level === 'easy' && random() < 0.6) return action(options[Math.floor(random() * options.length)], v.hand);
  return level === 'hard' ? deep(v, options, random) : quick(v.hand, options, v.counts[nextSeat(v.seat, v.counts.length)], random);
}
