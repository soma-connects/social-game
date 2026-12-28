// Voice Chess: pieces with names, and turning what was said into a move.
//
// Pure on purpose, shared by the server (who owns the names) and the client
// (which does the listening). The recogniser will misspell a name more often
// than not, so nothing here asks for an exact match: it only has to work out
// which of at most sixteen names was meant.

import { ChessPieceColor, VoiceChessState, VoiceNameSet, VoicePiece } from './chessTypes';

type PieceNames = Record<string, VoicePiece>;

// ------------------------------------------------------------------ name sets

/** Back rank a-h, then the pawns a-h. Pawns are short: they are called most. */
type SideNames = { back: string[]; pawns: string[] };

// Names within a side are kept well apart in sound, and none of them sounds
// like something people say while they play (there are tests for both);
// the two sides never share one, so "Apollo captured Pluto" is unambiguous.
const COSMIC: Record<ChessPieceColor, SideNames> = {
  w: {
    back: ['Titan', 'Meteor', 'Galileo', 'Luna', 'Apollo', 'Nebula', 'Jupiter', 'Pegasus'],
    pawns: ['Buzz', 'Cosmo', 'Dusty', 'Flash', 'Vega', 'Nova', 'Pixel', 'Widget'],
  },
  b: {
    back: ['Atlas', 'Dragon', 'Eclipse', 'Aurora', 'Neptune', 'Callisto', 'Voyager', 'Vulcan'],
    pawns: ['Blaze', 'Astro', 'Laika', 'Juno', 'Pluto', 'Nimbus', 'Twinkle', 'Zenith'],
  },
};

const ENGLISH: Record<ChessPieceColor, SideNames> = {
  w: {
    back: ['Arthur', 'Jack', 'Oliver', 'Victoria', 'George', 'Penny', 'Max', 'Hector'],
    pawns: ['Amy', 'Billy', 'Chloe', 'Daisy', 'Frank', 'Lucy', 'Sam', 'Toby'],
  },
  b: {
    back: ['Edgar', 'Felix', 'Martha', 'Charlotte', 'Henry', 'Simon', 'Rocky', 'Winston'],
    pawns: ['Alice', 'Bob', 'Emma', 'Gary', 'Kate', 'Nancy', 'Peter', 'Zoe'],
  },
};

export const VOICE_NAME_SETS: { id: VoiceNameSet; label: string; blurb: string }[] = [
  { id: 'cosmic', label: 'Space', blurb: 'Apollo, Luna, Jupiter' },
  { id: 'english', label: 'English', blurb: 'George, Victoria, Jack' },
  { id: 'mixed', label: 'Mixed', blurb: 'Luna leads, Billy marches' },
  { id: 'friends', label: 'Friends', blurb: 'Pieces named after this room' },
];

export function isVoiceNameSet(value: unknown): value is VoiceNameSet {
  return VOICE_NAME_SETS.some((s) => s.id === value);
}

export function sideNames(set: VoiceNameSet, color: ChessPieceColor): SideNames {
  // 'friends' is the space set until dealInFriends puts the room on it.
  if (set === 'cosmic' || set === 'friends') return COSMIC[color];
  if (set === 'english') return ENGLISH[color];
  return { back: COSMIC[color].back, pawns: ENGLISH[color].pawns };
}

export function startingVoiceState(set: VoiceNameSet): VoiceChessState {
  const side = (color: ChessPieceColor): PieceNames => {
    const { back, pawns } = sideNames(set, color);
    const out: PieceNames = {};
    [...'abcdefgh'].forEach((file, i) => {
      out[`${file}${color === 'w' ? 1 : 8}`] = { name: back[i], heard: [] };
      out[`${file}${color === 'w' ? 2 : 7}`] = { name: pawns[i], heard: [] };
    });
    return out;
  };
  return { nameSet: set, names: { w: side('w'), b: side('b') }, lastLine: null };
}

// ------------------------------------------------------ names following pieces

export interface NamedMove {
  color: ChessPieceColor;
  from: string;
  to: string;
  /** chess.js move flags: e = en passant, k / q = castling. */
  flags: string;
}

/**
 * Carries the names along with a move that has just been played.
 *
 * A FEN says there is a knight on f3, not which knight, so identity has to be
 * tracked move by move. A promoted pawn keeps its name.
 */
export function moveVoiceNames(voice: VoiceChessState, move: NamedMove): VoiceChessState {
  const own = { ...voice.names[move.color] };
  const enemyColor: ChessPieceColor = move.color === 'w' ? 'b' : 'w';
  const enemy = { ...voice.names[enemyColor] };

  const mover = own[move.from];
  delete own[move.from];
  if (mover) own[move.to] = mover;

  // En passant takes a pawn that is beside the destination, not on it.
  const takenOn = move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` : move.to;
  const taken = enemy[takenOn];
  delete enemy[takenOn];

  if (move.flags.includes('k') || move.flags.includes('q')) {
    const rank = move.from[1];
    const [rookFrom, rookTo] = move.flags.includes('k') ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`];
    const rook = own[rookFrom];
    delete own[rookFrom];
    if (rook) own[rookTo] = rook;
  }

  const who = mover?.name ?? 'A piece';
  return {
    ...voice,
    names: move.color === 'w' ? { w: own, b: enemy } : { w: enemy, b: own },
    lastLine: taken ? `${who} captured ${taken.name}!` : `${who} moved to ${move.to.toUpperCase()}`,
  };
}

// Friends stand on the back rank, queen first. Never the king: he cannot be
// captured, and seeing a friend captured is the point.
const FRIEND_FILES = 'dbgcfah';

/**
 * Names pieces after the people in the room: each player is their own king, and
 * everyone else is dealt out between the two armies in turn.
 *
 * A name that cannot be told apart from one already on that side is left out
 * rather than refused, since nobody chose it and the match must still start.
 */
export function dealInFriends(
  voice: VoiceChessState,
  kings: Record<ChessPieceColor, string | null>,
  others: string[]
): VoiceChessState {
  let next = voice;
  const place = (color: ChessPieceColor, file: string, rawName: string): boolean => {
    const name = rawName.replace(/[^\p{L}\p{M}'’ -]/gu, '').trim().split(/\s+/).slice(0, 2).join(' ').slice(0, MAX_PIECE_NAME);
    const enemies = Object.values(next.names[color === 'w' ? 'b' : 'w']);
    if (enemies.some((p) => normalise(p.name) === normalise(name))) return false;
    const result = renamePiece(next, color, `${file}${color === 'w' ? 1 : 8}`, name, []);
    if (result.status === 'ok') next = result.voice;
    return result.status === 'ok';
  };

  if (kings.w) place('w', 'e', kings.w);
  if (kings.b) place('b', 'e', kings.b);
  const used = { w: 0, b: 0 };
  others.forEach((name, i) => {
    const color: ChessPieceColor = i % 2 === 0 ? 'w' : 'b';
    const file = FRIEND_FILES[used[color]];
    if (file && place(color, file, name)) used[color]++;
  });
  return next;
}

// -------------------------------------------------------------------- matching

function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Folds spellings that sound alike, so "Chukwu" and "Chuku" meet. */
function soundKey(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/ch|sh/g, 'x')
    .replace(/ck|c|q/g, 'k')
    .replace(/th/g, 't')
    .replace(/z/g, 's')
    .replace(/[eiy]+/g, 'i')
    .replace(/[ou]+/g, 'o')
    .replace(/h/g, '')
    .replace(/(.)\1+/g, '$1');
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const max = Math.max(a.length, b.length);
  if (!a.length || !b.length) return 0;
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let i = 1; i <= b.length; i++) {
    const curr = [i];
    for (let j = 1; j <= a.length; j++) {
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[j - 1] === b[i - 1] ? 0 : 1));
    }
    prev = curr;
  }
  return 1 - prev[a.length] / max;
}

/** How alike two names sound, 0 to 1. */
export function nameSimilarity(a: string, b: string): number {
  const x = normalise(a).replace(/ /g, '');
  const y = normalise(b).replace(/ /g, '');
  if (!x || !y) return 0;
  return Math.max(similarity(x, y), similarity(soundKey(x), soundKey(y)) * 0.97);
}

/** Two names on one side at or above this are too easy to confuse. */
export const TOO_ALIKE = 0.75;
const MATCH_LONG = 0.65;
const MATCH_SHORT = 0.75;
/** A best guess must beat the runner-up by this, or we ask again. */
const CLEAR_LEAD = 0.08;

const UNITS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const NUMBER_WORDS = new Map<string, number>([
  ...UNITS.map((w, i) => [w, i + 1] as [string, number]),
  ...['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'].map(
    (w, i) => [w, i + 10] as [string, number]
  ),
]);
/** Everyday words that are usually a misheard number, but only when said alone. */
const NUMBER_SOUNDALIKES = new Map([['won', 1], ['to', 2], ['too', 2], ['tree', 3], ['free', 3], ['for', 4], ['ate', 8]]);

const LETTER_WORDS = new Map<string, string>([
  ...[...'abcdefgh'].map((l) => [l, l] as [string, string]),
  ['be', 'b'], ['bee', 'b'], ['see', 'c'], ['sea', 'c'], ['dee', 'd'], ['ef', 'f'], ['eff', 'f'], ['gee', 'g'], ['aitch', 'h'],
]);
/** Letters that rhyme, and so are swapped constantly by any recogniser. */
const RHYMING = 'bcdeg';

const CANCEL_WORDS = new Set(['no', 'nope', 'cancel', 'stop', 'wait', 'undo', 'back']);
const FILLER_WORDS = new Set([
  'move', 'go', 'goes', 'take', 'takes', 'capture', 'eat', 'chop', 'please', 'the', 'my', 'and', 'on', 'number', 'square', 'piece', 'um', 'uh', 'oh', 'ok', 'okay', 'yes',
]);

function isReserved(token: string): boolean {
  return (
    /^\d+$/.test(token) ||
    /^[a-h][1-8]$/.test(token) ||
    NUMBER_WORDS.has(token) ||
    NUMBER_SOUNDALIKES.has(token) ||
    LETTER_WORDS.has(token) ||
    CANCEL_WORDS.has(token) ||
    FILLER_WORDS.has(token)
  );
}

interface NameHit {
  square: string;
  name: string;
  score: number;
  /** Token index just past the matched name. */
  end: number;
}

/** The best-sounding match for each candidate, strongest first. */
function rankNames(tokens: string[], pieces: PieceNames): NameHit[] {
  const hits: NameHit[] = [];
  for (const [square, piece] of Object.entries(pieces)) {
    let best: NameHit | null = null;
    // Up to three words, because "Galileo" comes back as "gala layo".
    for (let start = 0; start < tokens.length; start++) {
      for (let end = start + 1; end <= Math.min(tokens.length, start + 3); end++) {
        const words = tokens.slice(start, end);
        if (words.every(isReserved)) continue;
        // A window ending in "2" would swallow the destination.
        if (end - start > 1 && isReserved(words[words.length - 1]) && !piece.heard.includes(words.join(' '))) continue;
        const said = words.join('');
        for (const target of [piece.name, ...piece.heard]) {
          const need = normalise(target).replace(/ /g, '').length <= 4 ? MATCH_SHORT : MATCH_LONG;
          const score = nameSimilarity(said, target);
          if (score >= need && (!best || score > best.score)) best = { square, name: piece.name, score, end };
        }
      }
    }
    if (best) hits.push(best);
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** Numbers the squares a piece can reach in reading order, as the player sees them. */
export function orderTargets(squares: string[], flipped: boolean): string[] {
  const dir = flipped ? -1 : 1;
  return [...new Set(squares)].sort(
    (a, b) => dir * (Number(b[1]) - Number(a[1])) || dir * (a.charCodeAt(0) - b.charCodeAt(0))
  );
}

type Destination = { kind: 'square'; square: string } | { kind: 'bad'; said: string } | { kind: 'none' };

function readDestination(tokens: string[], targets: string[], alone: boolean): Destination {
  const digitOf = (t: string | undefined) => (t === undefined ? NaN : /^\d+$/.test(t) ? Number(t) : NUMBER_WORDS.get(t) ?? NaN);

  const asSquare = (letter: string, digit: number): Destination => {
    const said = `${letter}${digit}`;
    if (targets.includes(said)) return { kind: 'square', square: said };
    if (RHYMING.includes(letter)) {
      const rhymes = targets.filter((t) => RHYMING.includes(t[0]) && t[1] === String(digit));
      if (rhymes.length === 1) return { kind: 'square', square: rhymes[0] };
    }
    return { kind: 'bad', said };
  };

  for (let i = 0; i < tokens.length; i++) {
    const glued = /^([a-h])([1-8])$/.exec(tokens[i]);
    if (glued) return asSquare(glued[1], Number(glued[2]));
    const letter = LETTER_WORDS.get(tokens[i]);
    let digit = digitOf(tokens[i + 1]);
    if (letter && Number.isNaN(digit) && i + 2 === tokens.length) digit = NUMBER_SOUNDALIKES.get(tokens[i + 1]) ?? NaN;
    if (letter && digit >= 1 && digit <= 8) return asSquare(letter, digit);
  }

  for (let i = 0; i < tokens.length; i++) {
    let n = digitOf(tokens[i]);
    if (Number.isNaN(n)) continue;
    // "Go to one" can come back as "go 2 1": that first 2 was only "to".
    if (n === 2 && !Number.isNaN(digitOf(tokens[i + 1]))) continue;
    const unit = digitOf(tokens[i + 1]);
    if (n === 20 && unit >= 1 && unit <= 9) n += unit;
    return targets[n - 1] ? { kind: 'square', square: targets[n - 1] } : { kind: 'bad', said: String(n) };
  }

  // "to" is only "two" when it is the whole utterance or follows another "to",
  // as in "go to to"; in "Apollo to…" the player simply has not finished.
  if ((alone && tokens.length === 1) || tokens[tokens.length - 2] === 'to') {
    const n = NUMBER_SOUNDALIKES.get(tokens[tokens.length - 1]);
    if (n && targets[n - 1]) return { kind: 'square', square: targets[n - 1] };
  }
  return { kind: 'none' };
}

export interface VoiceContext {
  own: PieceNames;
  enemy: PieceNames;
  /** Every legal move for the side to play. */
  moves: { from: string; to: string }[];
  selected: string | null;
  /** The board is drawn from Black's side, which changes the numbering. */
  flipped: boolean;
}

export type VoiceCommand =
  | { kind: 'select'; square: string; score: number }
  | { kind: 'move'; from: string; to: string }
  | { kind: 'cancel' }
  | { kind: 'stuck'; name: string }
  | { kind: 'unsure'; names: string[] }
  | { kind: 'bad_square'; name: string; said: string }
  | { kind: 'none' };

/** Works out what the player meant. Never returns a move that is not legal. */
export function interpretUtterance(text: string, ctx: VoiceContext): VoiceCommand {
  let tokens = normalise(text).split(' ').filter(Boolean);

  // "Two… no, three": only what follows the last "no" counts.
  const cancelAt = tokens.reduce((last, t, i) => (CANCEL_WORDS.has(t) ? i : last), -1);
  if (cancelAt >= 0) {
    tokens = tokens.slice(cancelAt + 1);
    if (tokens.every((t) => FILLER_WORDS.has(t))) return { kind: 'cancel' };
  }
  if (tokens.length === 0) return { kind: 'none' };

  const targetsOf = (from: string) =>
    orderTargets(ctx.moves.filter((m) => m.from === from).map((m) => m.to), ctx.flipped);
  /** Enemy pieces this one can take, so "take Bisi" works. */
  const victims = (from: string): PieceNames =>
    Object.fromEntries(targetsOf(from).filter((sq) => ctx.enemy[sq]).map((sq) => [sq, ctx.enemy[sq]]));

  const ownHits = rankNames(tokens, ctx.own);
  const best = ownHits[0];

  if (ctx.selected) {
    const [victim, second] = rankNames(tokens, victims(ctx.selected));
    if (victim && victim.score > (best?.score ?? 0) && victim.score - (second?.score ?? 0) >= CLEAR_LEAD) {
      return { kind: 'move', from: ctx.selected, to: victim.square };
    }
  }

  if (best) {
    const rival = ownHits[1];
    if (rival && best.score - rival.score < CLEAR_LEAD) return { kind: 'unsure', names: [best.name, rival.name] };

    const targets = targetsOf(best.square);
    if (targets.length === 0) return { kind: 'stuck', name: best.name };

    const rest = tokens.slice(best.end);
    const [victim, second] = rankNames(rest, victims(best.square));
    if (victim && victim.score - (second?.score ?? 0) >= CLEAR_LEAD) {
      return { kind: 'move', from: best.square, to: victim.square };
    }
    const dest = readDestination(rest, targets, false);
    if (dest.kind === 'square') return { kind: 'move', from: best.square, to: dest.square };
    if (dest.kind === 'bad') return { kind: 'bad_square', name: best.name, said: dest.said };
    return { kind: 'select', square: best.square, score: best.score };
  }

  if (ctx.selected) {
    const dest = readDestination(tokens, targetsOf(ctx.selected), true);
    if (dest.kind === 'square') return { kind: 'move', from: ctx.selected, to: dest.square };
    if (dest.kind === 'bad') {
      return { kind: 'bad_square', name: ctx.own[ctx.selected]?.name ?? 'That piece', said: dest.said };
    }
  }
  return { kind: 'none' };
}

// ---------------------------------------------------------------- custom names

export const MAX_PIECE_NAME = 16;
const MAX_HEARD = 4;

export type RenameResult =
  | { status: 'ok'; voice: VoiceChessState }
  | { status: 'refused'; error: string };

/**
 * Gives a piece the player's own name, plus what the recogniser wrote down when
 * they said it. Those spellings count as the name from then on, which is what
 * makes a name the model has never met usable at all.
 */
export function renamePiece(
  voice: VoiceChessState,
  color: ChessPieceColor,
  square: string,
  rawName: unknown,
  rawHeard: unknown
): RenameResult {
  const refused = (error: string): RenameResult => ({ status: 'refused', error });
  const side = voice.names[color];
  if (!side[square]) return refused('That piece is no longer on the board');

  const name = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2 || name.length > MAX_PIECE_NAME) return refused(`Names are 2 to ${MAX_PIECE_NAME} letters`);
  if (!/^[\p{L}\p{M}][\p{L}\p{M}'’ -]*$/u.test(name) || !/^[a-z]/.test(normalise(name))) {
    return refused('Use letters only for a name');
  }
  const words = normalise(name).split(' ');
  if (words.length > 3) return refused('Use three words at most');
  if (words.every(isReserved)) return refused(`"${name}" is a word the game listens for. Pick another`);

  const others = Object.entries(side).filter(([sq]) => sq !== square).map(([, p]) => p);
  const clash = others.find((p) => [p.name, ...p.heard].some((n) => nameSimilarity(n, name) >= TOO_ALIKE));
  if (clash) return refused(`"${name}" sounds too much like ${clash.name}. Pick another`);

  const heard = (Array.isArray(rawHeard) ? rawHeard : [])
    .filter((h): h is string => typeof h === 'string')
    .map((h) => normalise(h).slice(0, 40).trim())
    .filter((h) => {
      const parts = h.split(' ');
      if (!h || parts.length > 3 || parts.every(isReserved) || parts.some((p) => CANCEL_WORDS.has(p))) return false;
      return !others.some((p) => [p.name, ...p.heard].some((n) => nameSimilarity(n, h) >= TOO_ALIKE));
    });

  return {
    status: 'ok',
    voice: {
      ...voice,
      names: {
        ...voice.names,
        [color]: { ...side, [square]: { name, heard: [...new Set(heard)].slice(0, MAX_HEARD) } },
      },
    },
  };
}
