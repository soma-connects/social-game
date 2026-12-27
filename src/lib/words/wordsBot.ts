import type { BotLevel } from '../table/tableTypes';
import { arrow, arrowAt, common } from './dictionary';
import { BONUS, Cell, FULL, MIDDLE, POINTS, Placed, RACK, TILES, cellsOf } from './wordsRules';

/**
 * The computer player for Words. It is given its own tiles and the board, finds every move there is,
 * and picks one. From the skill-games project.
 */

const ALL = 2 ** 26 - 1;
const code = (l: string) => l.charCodeAt(0) - 97;
const letterOf = (n: number) => String.fromCharCode(97 + n);

interface Put {
  square: number;
  letter: number;
  blank: boolean;
}
interface Found {
  tiles: Put[];
  score: number;
}

/** Every legal move for this hand, with words at least this common: 3 everyday, 2 well known, 1 all. */
export function findMoves(board: string, hand: number[], least: number): Found[] {
  const grid = cellsOf(board);
  const out: Found[] = [];
  const rack = new Uint8Array(27);
  for (const id of hand) rack[TILES[id] === '?' ? 26 : code(TILES[id])] += 1;
  const first = grid.every((c) => !c);

  // Across, then down.
  for (const step of [1, 15]) {
    const square = (r: number, c: number) => (step === 1 ? r * 15 + c : c * 15 + r);
    const at = (r: number, c: number): Cell | null => (r < 0 || c < 0 || r > 14 || c > 14 ? null : grid[square(r, c)]);
    const value = (t: Cell) => (t.blank ? 0 : POINTS[t.letter]);
    for (let r = 0; r < 15; r += 1) {
      // For each empty square: which letters also make a word the other way, and what that word is worth.
      const row = Array.from({ length: 15 }, (_, c): { tile: Cell | null; fits: number; sum: number } => {
        const tile = at(r, c);
        if (tile) return { tile, fits: 0, sum: -1 };
        let up = r - 1;
        let down = r + 1;
        while (at(up, c)) up -= 1;
        while (at(down, c)) down += 1;
        if (up === r - 1 && down === r + 1) return { tile, fits: ALL, sum: -1 };
        let [node, sum] = [1, 0];
        for (let k = up + 1; k < r; k += 1) {
          node = arrow(node, code(at(k, c)!.letter)) >>> 8;
          sum += value(at(k, c)!);
        }
        for (let k = r + 1; k < down; k += 1) sum += value(at(k, c)!);
        let fits = 0;
        for (let i = node; i; i += 1) {
          const a = arrowAt(i);
          let end = a;
          for (let k = r + 1; k < down && end; k += 1) end = arrow(end >>> 8, code(at(k, c)!.letter));
          if (end && common(end) >= least) fits |= 1 << (a & 31);
          if (a & 32) break;
        }
        return { tile, fits, sum };
      });
      const anchor = (c: number) => !row[c].tile && (first ? square(r, c) === MIDDLE : row[c].sum >= 0 || !!row[c - 1]?.tile || !!row[c + 1]?.tile);

      let since = 0;
      for (let c = 0; c < 15; c += 1) {
        if (!anchor(c)) {
          if (row[c].tile) since = c + 1;
          continue;
        }
        // Walk the dictionary from every starting square whose first anchor is this one.
        const joined = c > 0 && !!row[c - 1].tile;
        let from = c;
        if (joined) while (from > 0 && row[from - 1].tile) from -= 1;
        else while (from > since && !row[from - 1].tile && c - from < hand.length - 1) from -= 1;
        for (let s = from; s <= (joined ? from : c); s += 1) {
          const put: Put[] = [];
          const walk = (k: number, node: number, sum: number, times: number, side: number, ends: number): void => {
            if (k > c && ends >= least && put.length && !(k < 15 && row[k].tile)) out.push({ tiles: [...put], score: sum * times + side + (put.length === RACK ? FULL : 0) });
            if (k > 14 || !node) return;
            const q = row[k];
            if (q.tile) {
              const a = arrow(node, code(q.tile.letter));
              if (a) walk(k + 1, a >>> 8, sum + value(q.tile), times, side, common(a));
              return;
            }
            if (put.length === hand.length) return;
            const b = BONUS[square(r, k)];
            const lx = b === 'd' ? 2 : b === 't' ? 3 : 1;
            const wx = b === 'D' ? 2 : b === 'T' ? 3 : 1;
            for (let i = node; ; i += 1) {
              const a = arrowAt(i);
              const letter = a & 31;
              if ((q.fits >> letter) & 1) {
                for (const blank of [false, true]) {
                  const n = blank ? 26 : letter;
                  if (!rack[n]) continue;
                  const p = blank ? 0 : POINTS[letterOf(letter)] * lx;
                  rack[n] -= 1;
                  put.push({ square: square(r, k), letter, blank });
                  walk(k + 1, a >>> 8, sum + p, times * wx, side + (q.sum >= 0 ? (q.sum + p) * wx : 0), common(a));
                  put.pop();
                  rack[n] += 1;
                }
              }
              if (a & 32) break;
            }
          };
          walk(s, 1, 0, 1, 0, 0);
        }
        since = c + 1;
      }
    }
  }
  return out;
}

/** Finds which of the tiles in the hand make this move. */
function dress(hand: number[], tiles: Put[]): Placed[] {
  const left = [...hand];
  return tiles.map(({ square, letter, blank }) => {
    const [tile] = left.splice(left.findIndex((id) => TILES[id] === (blank ? '?' : letterOf(letter))), 1);
    return blank ? { square, tile, letter: letterOf(letter) } : { square, tile };
  });
}

const HOLD: Record<string, number> = { '?': 22, s: 7, e: 2, r: 1, n: 1, t: 1, x: 2, z: 1, q: -7, v: -3, w: -2, u: -1, j: -2 };
/** How useful the tiles are that would be kept. A blank and an S are worth holding; doubles and all vowels are not. */
function keep(hand: number[], tiles: Put[]): number {
  const n: Record<string, number> = {};
  for (const id of hand) n[TILES[id]] = (n[TILES[id]] ?? 0) + 1;
  for (const t of tiles) n[t.blank ? '?' : letterOf(t.letter)] -= 1;
  let [value, vowels, all] = [0, 0, 0];
  for (const [letter, count] of Object.entries(n)) {
    if (count <= 0) continue;
    all += count;
    if ('aeiou'.includes(letter)) vowels += count;
    value += (HOLD[letter] ?? 0) * count - (count - 1) * (letter === '?' ? 0 : 3);
  }
  return value - Math.abs(vowels - (all - vowels) * 0.75) * 1.2;
}

export type WordsMove = { kind: 'word'; placed: Placed[] } | { kind: 'swap'; ids: number[] } | { kind: 'pass' };

export function pickWord(v: { board: string; hand: number[]; bag: number }, level: BotLevel, random: () => number = Math.random): WordsMove {
  let moves = findMoves(v.board, v.hand, level === 'easy' ? 3 : level === 'medium' ? 2 : 1);
  if (!moves.length && level !== 'hard') moves = findMoves(v.board, v.hand, 1);
  if (!moves.length) return v.bag >= RACK ? { kind: 'swap', ids: [...v.hand] } : { kind: 'pass' };
  moves.sort((a, b) => b.score - a.score);
  let move = moves[0];
  if (level === 'easy') move = moves[Math.min(moves.length - 1, Math.floor(moves.length * (0.3 + random() * 0.45)))];
  else if (level === 'medium') move = moves[Math.floor(random() * Math.min(16, moves.length))];
  else {
    const worth = (m: Found) => m.score + (v.bag ? keep(v.hand, m.tiles) : m.tiles.length === v.hand.length ? 30 : m.tiles.length);
    move = moves.slice(0, 80).reduce((a, b) => (worth(b) > worth(a) ? b : a));
  }
  return { kind: 'word', placed: dress(v.hand, move.tiles) };
}
