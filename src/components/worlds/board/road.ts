// The main board as a road: what every space does, where the ways part, and how a piece gets from one space to another.
import { BOARD_GRAPH, FINISH_NODE, PREV_NODES, walkBack, walkForward } from '@/lib/gameRules';
import type { BoardEventKind } from '@/lib/types';

const { max, min, floor } = Math;

export type Kind = 'start' | 'step' | 'safe' | 'wormhole' | 'station' | 'asteroids' | 'trap' | 'supply' | 'dare' | 'duel' | 'finish';

const KINDS: Record<string, Kind> = { empty: 'step', normal: 'safe', buff: 'wormhole', mystery: 'station', debuff: 'asteroids', trap: 'trap', bonus: 'supply', dare: 'dare', duel: 'duel' };
export const kindOf = (id: number): Kind => (id === 0 ? 'start' : id === FINISH_NODE ? 'finish' : KINDS[BOARD_GRAPH[id]?.type] ?? 'step');

/** What each kind of space does, in words. This has to match `resolveTile`, which is what really happens. */
export const SAYS: Record<Kind, { name: string; does: string; badge?: string }> = {
  start: { name: 'Launchpad', does: 'Everybody takes off from here.', badge: 'START' },
  step: { name: 'Open road', does: 'Nothing happens here.' },
  safe: { name: 'Quiet spot', does: 'A safe place to stop.' },
  wormhole: { name: 'Wormhole', does: 'Throws you 5 spaces ahead.', badge: '+5' },
  station: { name: 'Space station', does: 'Gives you a shield. It stops the next asteroid, dare or freeze.', badge: 'SHIELD' },
  asteroids: { name: 'Asteroid field', does: 'Knocks you back 3 spaces, unless you have a shield.', badge: '-3' },
  trap: { name: 'Minefield', does: 'Knocks you back 3 spaces and starts a sudden debate, unless you have a shield.', badge: '-3' },
  supply: { name: 'Supply drop', does: 'Gives you 75 coins for the shop.', badge: '+75' },
  dare: { name: 'Dare stage', does: 'Somebody dares you, and the others judge how you did.', badge: 'DARE' },
  duel: { name: 'Duel arena', does: 'You argue against a rival, and the others vote.', badge: 'DUEL' },
  finish: { name: 'Star palace', does: 'The first one here wins.', badge: 'FINISH' },
};

/** The colour of each kind of space. The road round it and the words about it use the same one: see HUE in tools/board-art/road.mjs. */
export const HUE: Record<Kind, string> = { start: '#ffb52e', step: '#ffe2a8', safe: '#2f9bff', wormhole: '#8f4dff', station: '#12b8e6', asteroids: '#ff6a2c', trap: '#f5304c', supply: '#1fc974', dare: '#ff3fa8', duel: '#ff9a1f', finish: '#ffb91f' };

// ---- The roads ----
/** A stretch of road without a choice in it, both ends included. */
export interface Road {
  nodes: number[];
  /** It leaves a fork, and this is what makes it different from the other way. */
  way?: 'short' | 'long';
}

export const ROADS: Road[] = (() => {
  const joint = (id: number) => id === 0 || BOARD_GRAPH[id].next.length !== 1 || (PREV_NODES[id]?.length ?? 0) > 1;
  return Object.keys(BOARD_GRAPH).map(Number).filter(joint).flatMap((id) => {
    const roads = BOARD_GRAPH[id].next.map((first): Road => {
      const nodes = [id, first];
      while (!joint(nodes[nodes.length - 1])) nodes.push(BOARD_GRAPH[nodes[nodes.length - 1]].next[0]);
      return { nodes };
    });
    if (roads.length < 2) return roads;
    const least = min(...roads.map((r) => r.nodes.length));
    return roads.map((r) => ({ ...r, way: r.nodes.length === least ? 'short' as const : 'long' as const }));
  });
})();

/** The worlds each way out of a fork leads through, by its first space. `ink` is its colour as light along the road, `paint` the same on a button. */
const WAYS: Record<number, { through: string; ink: string; paint: string }> = {
  33: { through: 'Space station', ink: '#5cd8ff', paint: '#3dbdf5' },
  36: { through: 'Lava and gold', ink: '#ff9d3f', paint: '#ff8f2e' },
  69: { through: 'Over the moon', ink: '#d2c4ff', paint: '#c3b3ff' },
  72: { through: 'Glowing forest', ink: '#4dffa6', paint: '#35d07c' },
};
export const wayInk = (first: number) => WAYS[first]?.ink ?? '#ffce54';
/** The ways that leave to the left, for somebody looking down the road. */
const LEFT = [33, 72];

/** What waits down each way out of a fork, up to where the two ways meet again. From left to right, as they are on the screen. */
export const forkFacts = (id: number) =>
  ROADS.filter((r) => r.nodes[0] === id && r.way).sort((a, b) => +LEFT.includes(b.nodes[1]) - +LEFT.includes(a.nodes[1])).map((r) => ({
    node: r.nodes[1],
    way: r.way!,
    through: WAYS[r.nodes[1]]?.through ?? (r.way === 'short' ? 'Short way' : 'Long way'),
    ink: WAYS[r.nodes[1]]?.paint ?? '#ffc629',
    steps: r.nodes.length - 1,
    spaces: [...new Set(r.nodes.slice(1, -1).map(kindOf))].filter((k) => k !== 'step' && k !== 'safe'),
  }));

// ---- Getting from one space to another ----
const search = (from: number, to: number, edges: (id: number) => number[]): number[] | null => {
  const queue = [[from]], seen = new Set([from]);
  while (queue.length) {
    const path = queue.shift()!;
    for (const next of edges(path[path.length - 1])) {
      if (seen.has(next)) continue;
      const longer = [...path, next];
      if (next === to) return longer;
      seen.add(next);
      queue.push(longer);
    }
  }
  return null;
};
const ahead = (from: number, to: number) => (from === to ? [from] : search(from, to, (id) => BOARD_GRAPH[id]?.next ?? []));
const behind = (from: number, to: number) => (from === to ? [from] : search(from, to, (id) => PREV_NODES[id] ?? []));

/**
 * Walks the road between two spaces, along real connections in either direction.
 *
 * Space ids are names, not distances: id 24 sits one step from the start while
 * id 23 is the finish, so a path made from id arithmetic would be a tour of
 * unrelated corners of the map.
 */
export const graphPath = (from: number, to: number): number[] =>
  // Not connected either way: jump rather than invent a route.
  ahead(from, to) ?? behind(from, to) ?? [from, to];

/** One part of a journey. */
export interface Leg {
  how: 'walk' | 'warp' | 'knocked' | 'boost' | 'pulled' | 'home';
  path: number[];
  /** Knocked back by a rock from the sky, or by a mine going off underneath. */
  by?: 'rock' | 'mine';
}

/** What the room says just happened to this piece. */
export interface Happening {
  kind: BoardEventKind;
  from?: number;
  to?: number;
}

/**
 * How a piece got to where the room says it is now.
 *
 * The room only sends where a piece ended up. A wormhole or an asteroid also
 * says what happened there, but not on which space: that is worked out here, so
 * a piece can walk to the space first and be thrown from it afterwards.
 */
export const planMove = (from: number, to: number, happened: Happening | null): Leg[] => {
  if (from === to && !happened) return [];
  const walk = (a: number, b: number): Leg[] => {
    if (a === b) return [];
    const path = ahead(a, b);
    if (path) return [{ how: 'walk', path }];
    const back = behind(a, b);
    // Sent all the way home is a flight, not forty steps in reverse.
    return back && back.length <= 9 ? [{ how: 'pulled', path: back }] : [{ how: 'home', path: [a, b] }];
  };
  /** The nearest space ahead, or right here, of one of these kinds, that would send a piece to `to`. */
  const landing = (kinds: Kind[], sends: (id: number) => number) =>
    Object.keys(BOARD_GRAPH).map(Number).filter((id) => kinds.includes(kindOf(id)) && sends(id) === to)
      .map((id) => ({ id, path: ahead(from, id) })).filter((x) => x.path).sort((a, b) => a.path!.length - b.path!.length)[0]?.id;

  if (happened && (happened.to === undefined || happened.to === to)) {
    const { kind } = happened;
    if (kind === 'wormhole') {
      const at = landing(['wormhole'], (id) => walkForward(id, 5));
      if (at !== undefined) return [...walk(from, at), { how: 'warp', path: graphPath(at, to) }];
    }
    if (kind === 'asteroid') {
      const at = landing(['asteroids', 'trap'], (id) => walkBack(id, 3)) ?? from;
      return [...walk(from, at), { how: 'knocked', path: graphPath(at, to), by: kindOf(at) === 'trap' ? 'mine' : 'rock' }];
    }
    if (kind === 'boost') return [{ how: 'boost', path: graphPath(from, to) }];
    if (kind === 'rewind') return [{ how: 'pulled', path: graphPath(from, to) }];
    if (kind === 'bomb' && happened.from !== undefined && happened.from !== to) {
      // A buried mine: it went off where the piece had come to rest.
      const at = happened.from, back = behind(at, to);
      return [...walk(from, at), back && back.length <= 5 ? { how: 'knocked', path: back, by: 'mine' } : { how: 'home', path: [at, to] }];
    }
  }
  return walk(from, to);
};

/** From the answer coming in until the dice are put away and the piece sets off. */
export const DICE_MS = 1700;
/** How long an effect is on show when it does not move the piece. */
export const EFFECT_MS = 1500;
/** How long each part of a journey takes. A long walk goes at a run. */
export const legMs = ({ how, path }: Leg) => (how === 'walk' ? (path.length - 1) * (path.length > 9 ? 330 : 400) : how === 'home' ? 2000 : how === 'warp' ? 1700 : 1400);

/** Two dice for a total between 2 and 12. The same `seed` gives the same dice on every screen. */
export const diceFor = (total: number, seed: number): [number, number] => {
  const sum = max(2, min(12, Math.round(total))), least = max(1, sum - 6), most = min(6, sum - 1);
  const first = least + (floor(Math.abs(seed)) % (most - least + 1));
  return [first, sum - first];
};
