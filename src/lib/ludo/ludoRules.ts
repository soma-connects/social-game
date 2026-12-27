import { LudoColor, LudoRoomState, LudoToken } from './ludoTypes';
import { HOME, START, positionAt, stepOf } from './ludoSteps';

export const COLOR_START_POSITIONS = START;

/** What people call each colour. The yellow pieces are made of gold. */
export const COLOR_NAMES: Record<LudoColor, string> = { red: 'Red', green: 'Green', yellow: 'Gold', blue: 'Blue' };

// Safe tiles on 52-tile board (Starts + Star tiles)
export const SAFE_POSITIONS = new Set<number>([
  0, 8, 13, 21, 26, 34, 39, 47,
]);

// Turn progression order
export const LUDO_COLOR_ORDER: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

/**
 * 15x15 Coordinate Mapping for the 52 perimeter tiles.
 * (col: 0..14, row: 0..14)
 */
export const TRACK_GRID_COORDS: { col: number; row: number }[] = [
  // Red Track (0..12)
  { col: 1, row: 6 }, // 0 (Red Start)
  { col: 2, row: 6 }, // 1
  { col: 3, row: 6 }, // 2
  { col: 4, row: 6 }, // 3
  { col: 5, row: 6 }, // 4
  { col: 6, row: 5 }, // 5
  { col: 6, row: 4 }, // 6
  { col: 6, row: 3 }, // 7
  { col: 6, row: 2 }, // 8 (Star)
  { col: 6, row: 1 }, // 9
  { col: 6, row: 0 }, // 10
  { col: 7, row: 0 }, // 11
  { col: 8, row: 0 }, // 12

  // Green Track (13..25)
  { col: 8, row: 1 }, // 13 (Green Start)
  { col: 8, row: 2 }, // 14
  { col: 8, row: 3 }, // 15
  { col: 8, row: 4 }, // 16
  { col: 8, row: 5 }, // 17
  { col: 9, row: 6 }, // 18
  { col: 10, row: 6 }, // 19
  { col: 11, row: 6 }, // 20
  { col: 12, row: 6 }, // 21 (Star)
  { col: 13, row: 6 }, // 22
  { col: 14, row: 6 }, // 23
  { col: 14, row: 7 }, // 24
  { col: 14, row: 8 }, // 25

  // Yellow Track (26..38)
  { col: 13, row: 8 }, // 26 (Yellow Start)
  { col: 12, row: 8 }, // 27
  { col: 11, row: 8 }, // 28
  { col: 10, row: 8 }, // 29
  { col: 9, row: 8 }, // 30
  { col: 8, row: 9 }, // 31
  { col: 8, row: 10 }, // 32
  { col: 8, row: 11 }, // 33
  { col: 8, row: 12 }, // 34 (Star)
  { col: 8, row: 13 }, // 35
  { col: 8, row: 14 }, // 36
  { col: 7, row: 14 }, // 37
  { col: 6, row: 14 }, // 38

  // Blue Track (39..51)
  { col: 6, row: 13 }, // 39 (Blue Start)
  { col: 6, row: 12 }, // 40
  { col: 6, row: 11 }, // 41
  { col: 6, row: 10 }, // 42
  { col: 6, row: 9 }, // 43
  { col: 5, row: 8 }, // 44
  { col: 4, row: 8 }, // 45
  { col: 3, row: 8 }, // 46
  { col: 2, row: 8 }, // 47 (Star)
  { col: 1, row: 8 }, // 48
  { col: 0, row: 8 }, // 49
  { col: 0, row: 7 }, // 50
  { col: 0, row: 6 }, // 51
];

/**
 * Checks if a specific token can legally move given the dice roll.
 */
export function canMoveLudoToken(token: LudoToken, roll: number): boolean {
  const step = stepOf(token.color, token.position);
  // A six brings a piece out, and home needs the exact number.
  return step < 0 ? roll === 6 : step < HOME && step + roll <= HOME;
}

/**
 * Calculates the new position for a token after applying the roll.
 */
export function getLudoNextPosition(token: LudoToken, roll: number): number {
  const step = stepOf(token.color, token.position);
  return positionAt(token.color, step < 0 ? 0 : step + roll);
}

/**
 * Puts a rolled number on the table for whoever is up.
 *
 * Passes the turn on when nothing can move, or on a third six in a row. Returns
 * the piece to move when there is no choice to make, so nobody waits on a tap
 * that could only mean one thing.
 */
export function rollLudo(ls: LudoRoomState, roll: number, isAbsent: (playerId: string) => boolean): LudoToken | null {
  const color = ls.activeColor;
  ls.seq = (ls.seq ?? 0) + 1;
  ls.rollSeq = ls.seq;
  ls.roller = color;
  ls.lastRoll = roll;
  ls.diceValue = roll;
  ls.hasRolled = true;
  ls.consecutiveSixes = roll === 6 ? ls.consecutiveSixes + 1 : 0;

  const pass = (why: string) => {
    ls.lastActionText = `${ludoName(ls, color)} rolled ${why}`;
    ls.consecutiveSixes = 0;
    ls.hasRolled = false;
    ls.diceValue = null;
    ls.activeColor = nextLudoColor(ls, color, isAbsent);
    return null;
  };
  if (ls.consecutiveSixes >= 3) return pass('a third six, which loses the turn.');
  const canMove = ls.tokens[color].filter((t) => canMoveLudoToken(t, roll));
  if (!canMove.length) return pass(`${roll}. Nothing could move.`);
  // Horses on the same square are the same choice.
  return canMove.every((t) => t.position === canMove[0].position) ? canMove[0] : null;
}

/**
 * Plays one piece with the number on the die, and passes the turn on or keeps it.
 * A six, sending a piece back, or getting one home all earn another roll.
 */
export function playLudoToken(
  ls: LudoRoomState,
  token: LudoToken,
  roll: number,
  isAbsent: (playerId: string) => boolean
): { sentHome: LudoColor[]; won: boolean } {
  const { color } = token;
  const from = token.position;
  const to = getLudoNextPosition(token, roll);
  token.position = to;

  const sentHome: LudoColor[] = [];
  if (to >= 0 && to < 52 && !SAFE_POSITIONS.has(to)) {
    for (const other of LUDO_COLOR_ORDER) {
      if (other === color) continue;
      for (const enemy of ls.tokens[other]) {
        if (enemy.position !== to) continue;
        enemy.position = -1;
        sentHome.push(other);
      }
    }
  }

  const won = !ls.winner && ls.tokens[color].every((t) => t.position === 999);
  if (won) {
    ls.winner = color;
    ls.rankings.push(color);
  }

  const again = !won && (roll === 6 || sentHome.length > 0 || to === 999);
  const did = won
    ? 'brought the last horse home'
    : sentHome.length
      ? `sent a ${COLOR_NAMES[sentHome[0]].toLowerCase()} horse back`
      : to === 999
        ? 'brought a horse home'
        : from < 0
          ? 'brought a horse out'
          : `moved ${roll}`;
  ls.lastActionText = `${ludoName(ls, color)} ${did}${again ? ' and rolls again' : ''}.`;
  ls.lastMove = { color, id: token.id, from, to, hit: sentHome.length > 0, seq: ls.seq ?? 0 };
  ls.hasRolled = false;
  ls.diceValue = null;
  if (!again) {
    ls.consecutiveSixes = 0;
    if (!won) ls.activeColor = nextLudoColor(ls, color, isAbsent);
  }
  return { sentHome, won };
}

/** Whoever sits at a colour: their name, or "Red bot". */
export function ludoName(ls: LudoRoomState, color: LudoColor): string {
  const seat = ls.players.find((p) => p.color === color);
  return seat && !seat.isAi ? seat.name : `${COLOR_NAMES[color]} bot`;
}

/**
 * Bot AI Decision Maker: selects the best token to move.
 */
export function chooseBestLudoMove(
  tokens: LudoToken[],
  roll: number,
  allTokens: Record<LudoColor, LudoToken[]>
): LudoToken | null {
  const validTokens = tokens.filter((t) => canMoveLudoToken(t, roll));
  if (validTokens.length === 0) return null;
  if (validTokens.length === 1) return validTokens[0];

  // 1. Prioritize finishing in Home (position 999)
  const finisher = validTokens.find((t) => getLudoNextPosition(t, roll) === 999);
  if (finisher) return finisher;

  // 2. Prioritize capturing an opponent
  for (const t of validTokens) {
    const nextPos = getLudoNextPosition(t, roll);
    if (nextPos >= 0 && nextPos < 52 && !SAFE_POSITIONS.has(nextPos)) {
      for (const [color, enemyTokens] of Object.entries(allTokens)) {
        if (color === t.color) continue;
        if (enemyTokens.some((e) => e.position === nextPos)) {
          return t; // Capture move!
        }
      }
    }
  }

  // 3. Prioritize releasing a token from Yard on roll of 6
  if (roll === 6) {
    const yardToken = validTokens.find((t) => t.position === -1);
    if (yardToken) return yardToken;
  }

  // 4. Advance the one that has come furthest from its own start
  return [...validTokens].sort((a, b) => stepOf(b.color, b.position) - stepOf(a.color, a.position))[0];
}

/** What the bot in the active seat has to do next, if it is a bot's turn at all. */
export type LudoBotAction = 'roll' | 'move' | null;

/**
 * Decides the bot's next step from the match state alone.
 *
 * Kept out of the component so the decision has one definition that can be
 * tested. It used to live inside an effect that listed its own busy flag as a
 * dependency: setting the flag re-ran the effect, whose cleanup cancelled the
 * timer it had just started, and the flag then stayed set forever. Every bot
 * seat sat there for good.
 */
export function nextBotAction(ls: LudoRoomState | null | undefined): LudoBotAction {
  if (!ls || ls.winner) return null;
  const seat = ls.players.find((p) => p.color === ls.activeColor);
  if (!seat?.isAi) return null;
  if (!ls.hasRolled) return 'roll';
  return ls.diceValue ? 'move' : null;
}

/**
 * The colour that moves after `from`, passing over humans who are not there.
 *
 * A player who closed the tab or lost signal cannot roll, and nothing else in
 * the match would ever move the turn past them. Bots are never absent. If every
 * human is gone the plain next colour is returned, so the match still advances
 * for whoever comes back.
 */
export function nextLudoColor(
  ls: LudoRoomState,
  from: LudoColor,
  isAbsent: (playerId: string) => boolean
): LudoColor {
  const start = LUDO_COLOR_ORDER.indexOf(from);
  for (let step = 1; step <= LUDO_COLOR_ORDER.length; step++) {
    const color = LUDO_COLOR_ORDER[(start + step) % LUDO_COLOR_ORDER.length];
    const seat = ls.players.find((p) => p.color === color);
    if (!seat || seat.isAi || !isAbsent(seat.playerId)) return color;
  }
  return LUDO_COLOR_ORDER[(start + 1) % LUDO_COLOR_ORDER.length];
}
