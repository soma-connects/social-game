// The room as the board needs it: what there is to see, and what is worth saying about it.
import { BOARD_GRAPH, STARTING_LIVES, boardProgress, personalDaresAllowed } from '@/lib/gameRules';
import type { BoardEvent, BoardEventKind, MapTheme, Player, RoomState } from '@/lib/types';
import { toFriends } from '../friends';
import type { BoardPicture } from './openBoard';
import { kindOf, type Kind } from './road';

/** Something that happened this long ago is still worth playing for somebody who has only just got here. */
const FRESH_MS = 12_000;

/** Colours that are easy to tell apart on the road, for when somebody else already has yours. */
const SPARE = ['#FFD000', '#EC4899', '#10B981', '#38BDF8', '#A855F7', '#F97316', '#EF4444', '#A3E635', '#2563EB', '#F5F0E6'];
/** Everybody's own colour. Two players may pick the same avatar, but never fly the same ship. */
export const colorsOf = (players: Player[]): Record<string, string> => {
  const taken = new Set<string>(), wanted = new Set(players.map((p) => p.avatar.color?.toUpperCase()));
  return Object.fromEntries(players.map((p) => {
    const own = p.avatar.color?.toUpperCase();
    // Rather one that nobody asked for, so that nobody else has to move over as well.
    const color = own && !taken.has(own) ? own : SPARE.find((c) => !taken.has(c) && !wanted.has(c)) ?? SPARE.find((c) => !taken.has(c)) ?? SPARE[0];
    taken.add(color);
    return [p.id, color];
  }));
};

const happeningOf = (event: BoardEvent): NonNullable<BoardPicture['event']> => {
  // A powerup says who used it, and separately who it was used on.
  const who = event.targetPlayerId ?? event.playerId;
  return { id: event.id, who, kind: event.kind, from: event.fromNode, to: event.toNode };
};

export const toPicture = (room: RoomState, turn: string, me: string, view: BoardPicture['view'], thrown: boolean): BoardPicture => {
  const active = room.players.find((p) => p.id === turn), colors = colorsOf(room.players);
  return {
    theme: room.theme || 'space',
    pieces: toFriends(room.players, me).map(({ face, ...friend }, i) => {
      const p = room.players[i];
      return { friend: { ...friend, color: colors[friend.id] }, at: BOARD_GRAPH[p.boardPosition] ? p.boardPosition : 0, lives: p.lives ?? STARTING_LIVES, shield: !!p.hasShield, frozen: !!p.skipNextTurn };
    }),
    turn,
    me,
    view,
    thrown,
    move: room.lastMove ? { at: room.lastMove.at, base: room.lastMove.base } : null,
    event: room.boardEvent ? happeningOf(room.boardEvent) : null,
    fork: room.phase === 'branch_choice' && active ? { at: active.boardPosition, left: active.remainingSteps ?? 1 } : null,
  };
};

/**
 * The moment before the newest event, for a board that opens just after it.
 *
 * A debate or a dare is settled on another screen, and the piece has moved by
 * the time the board is back. Starting from the moment before lets everybody
 * see it happen, rather than find somebody standing six spaces further back.
 */
export const justBefore = (picture: BoardPicture, event: BoardEvent | null | undefined, now: number): BoardPicture | null => {
  if (!event || !picture.event || now - event.at > FRESH_MS || event.fromNode === undefined || event.fromNode === event.toNode) return null;
  const { who, to } = picture.event;
  if (!picture.pieces.some((p) => p.friend.id === who && p.at === to)) return null;
  return { ...picture, event: null, fork: null, pieces: picture.pieces.map((p) => (p.friend.id === who ? { ...p, at: event.fromNode! } : p)) };
};

/**
 * Where a board that has only just opened starts from, or null for right here.
 *
 * `first` is how the room looked when this screen came up. The 3D takes a
 * moment to arrive, and whatever is rolled in that moment should still be seen.
 */
export const openingOf = (first: BoardPicture, picture: BoardPicture, event: BoardEvent | null | undefined, now: number): BoardPicture | null =>
  picture.move && picture.move.at !== first.move?.at && now - picture.move.at < FRESH_MS ? { ...first, thrown: false } : justBefore(picture, event, now);

/** Whether going from one picture to the next is something to watch, rather than to simply be there. The scene plays exactly these. */
export const isNews = (from: BoardPicture, to: BoardPicture): boolean =>
  (!!to.move && to.move.at !== from.move?.at) || (!!to.event && to.event.id !== from.event?.id) || to.pieces.some((p) => from.pieces.some((q) => q.friend.id === p.friend.id && q.at !== p.at));

/**
 * Where faces go along a line, so that two in the same place can both be seen.
 *
 * In percent, and in the order they came. Nobody ever changes places, and the
 * line is never left at either end.
 */
export const spread = (at: number[], gap: number): number[] => {
  const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b] || a - b), out = order.map((i) => Math.max(0, Math.min(100, at[i])));
  for (let i = 1; i < out.length; i += 1) out[i] = Math.max(out[i], out[i - 1] + gap);
  if (out.length) out[out.length - 1] = Math.min(out[out.length - 1], 100);
  for (let i = out.length - 2; i >= 0; i -= 1) out[i] = Math.min(out[i], out[i + 1] - gap);
  const back: number[] = [];
  order.forEach((who, i) => (back[who] = out[i]));
  return back;
};

/** What the night of each theme fades into, behind the words at the bottom. */
export const DEEP: Record<MapTheme, string> = { space: '#0d0b27', forest: '#06111d', village: '#130920', desert: '#150b1a', snow: '#081027', volcano: '#120613', cyberpunk: '#0d0626' };

/** How it is said. The room's own banners shout in capitals, with an emoji in front. */
const TITLES: Record<BoardEventKind, string> = {
  wormhole: 'Wormhole!',
  asteroid: 'Direct hit!',
  shield_block: 'Blocked!',
  shield_gain: 'Shield on!',
  supply_drop: '75 coins!',
  dare: 'Dare time!',
  duel: 'Duel!',
  finish: 'Home first!',
  boost: 'Rocket boost!',
  rewind: 'Pulled back!',
  freeze: 'Frozen!',
  bomb: 'Coin bomb!',
  shield_up: 'Shield on!',
};
/** Two things on the board share a kind with something else, and only their banner tells them apart. */
const failedDare = (e: BoardEvent) => e.kind === 'asteroid' && /dare/i.test(e.banner);
const lostDebate = (e: BoardEvent) => e.kind === 'asteroid' && /sudden/i.test(e.banner);
const mine = (e: BoardEvent) => e.kind === 'bomb' && e.fromNode !== undefined;

export const titleOf = (e: BoardEvent): string => (failedDare(e) ? 'Dare failed!' : lostDebate(e) ? 'Lost the debate!' : mine(e) ? 'Hidden mine!' : TITLES[e.kind] ?? 'Look out!');

/** What happened, told to the person looking: "You", or the name of whoever it was. */
export const storyOf = (e: BoardEvent, me: string): string => {
  const name = (id: string | undefined, called: string | undefined) => (id === me ? 'You' : called ?? 'Somebody');
  const who = name(e.playerId, e.playerName), hit = e.targetPlayerId ? name(e.targetPlayerId, e.targetPlayerName) : who;
  const s = (person: string, one = 's') => (person === 'You' ? '' : one), low = (person: string) => (person === 'You' ? 'you' : person);
  // An asteroid says how far in its banner. Its `fromNode` is where the roll began, not the space it struck.
  const said = Number(/(\d+) space/i.exec(e.banner)?.[1]), back = said || (e.fromNode === undefined || e.toNode === undefined ? 0 : boardProgress(e.fromNode) - boardProgress(e.toNode));
  const spaces = `${back} space${back === 1 ? '' : 's'}`;
  switch (e.kind) {
    case 'wormhole': return `${who} jump${s(who)} 5 spaces ahead.`;
    case 'shield_gain':
    case 'shield_up': return `The next hit cannot hurt ${low(who)}.`;
    case 'shield_block': return `${hit === 'You' ? 'Your' : `${hit}’s`} shield took it, and is used up.`;
    case 'supply_drop': return `${who} pick${s(who)} them up for the shop.`;
    case 'dare': return e.targetPlayerId ? `${who} dare${s(who)} ${low(hit)}. Everybody else judges.` : `Somebody has a dare for ${low(who)}.`;
    case 'duel': return `${who} ha${who === 'You' ? 've' : 's'} to out-argue a rival.`;
    case 'finish': return `${who} reached the Star palace.`;
    case 'boost': return `${who} race${s(who)} 3 spaces ahead.`;
    case 'rewind': return `${who} pull${s(who)} ${low(hit)} back 2 spaces.`;
    case 'freeze': return `${hit} ${hit === 'You' ? 'miss' : 'misses'} the next roll.`;
    case 'bomb': return mine(e) ? `${who} lose${s(who)} a life${e.toNode === 0 ? ' and start again' : back > 0 ? ` and fall${s(who)} back ${spaces}` : ''}.` : `${hit} lose${s(hit)} ${Math.abs(e.coins ?? 50)} coins.`;
    case 'asteroid': return failedDare(e) ? `${who} go${s(who, 'es')} back ${spaces} and miss${s(who, 'es')} the next roll.` : `${who} fall${s(who)} back ${spaces}.`;
    default: return e.message;
  }
};

/**
 * What became of a dare, a duel or a sudden debate, for a board that is back from it. Null for everything else, which speaks for itself.
 *
 * The room keeps the event that started it, so without this the board would
 * announce the same duel again after it is over.
 */
export const outcomeOf = (room: Pick<RoomState, 'players' | 'debateState' | 'events' | 'isPublic' | 'wasEverPublic'>, e: BoardEvent, me: string): { title: string; story: string } | null => {
  if (e.kind === 'dare') {
    // Nobody is dared in a room with strangers in it: the space does nothing.
    if (!personalDaresAllowed(room)) return { title: 'Dare stage', story: 'No dares in an open room, so carry on.' };
    const mine = (e.targetPlayerId ?? e.playerId) === me, name = e.targetPlayerName ?? e.playerName;
    // A failed one comes back as an event of its own. A passed one is only in the news, which has the latest first.
    if (/PASSED the dare/.test(room.events?.find((x) => /PASSED the dare|FAILED the dare|Nobody judged| dares /.test(x.text))?.text ?? '')) return { title: 'Dare passed!', story: `100 points for ${mine ? 'you' : name}.` };
    return { title: 'Dare over!', story: `${mine ? 'You are' : `${name} is`} back on the road.` };
  }
  if (e.kind === 'duel') {
    const duel = room.debateState?.phase === 'reveal' ? room.debateState : null, votes = Object.values(duel?.votes ?? {}), lead = votes.filter((v) => v === 1).length - votes.filter((v) => v === 2).length;
    const winner = duel && lead ? room.players.find((p) => p.id === (lead > 0 ? duel.player1Id : duel.player2Id)) : undefined;
    return { title: 'Duel over!', story: winner ? `${winner.id === me ? 'You' : winner.name} won the argument.` : 'Nobody won the argument.' };
  }
  // Losing the debate after a minefield is an event of its own. If the last one is still the mine itself, it was won.
  const debate = room.debateState;
  if (e.kind === 'asteroid' && debate?.source === 'trap' && debate.phase === 'reveal' && debate.player1Id === e.playerId && (debate.revealedAt ?? 0) > e.at) {
    return { title: 'Debate won!', story: `${e.playerId === me ? 'You talked your' : `${e.playerName} talked their`} way out of it, so no more spaces are lost.` };
  }
  return null;
};
