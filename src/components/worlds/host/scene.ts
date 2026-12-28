// What the game master feels, and about whom: everything the room knows, turned into one mood. No 3D in here.
import { STARTING_LIVES } from '@/lib/gameRules';
import type { AiMasterState, RoomState } from '@/lib/types';
import { toFriends } from '../friends';
import type { Mood } from './moods';
import type { HostScene } from './openHost';

/** What this screen knows that the room does not. */
export interface Here {
  /** He has said his line, and taken his moment over it. */
  settled: boolean;
  /** My answer is on its way to him, or he is writing the next challenge for me. */
  busy: 'judging' | 'writing' | null;
  /** 0 while there is plenty of time to answer, 1 when it has run out. */
  hurry: number;
}

/** What his last line was about, when it was not the round itself: money, or somebody talking back. */
export function aside(state: AiMasterState): { mood: Mood; about: string; kind: 'bribe' | 'chat' } | null {
  const { chat, hostLine } = state, bribes = state.bribes ?? [], paid = bribes[bribes.length - 1];
  if (!hostLine) return null;
  if (chat && chat.line === hostLine) return { mood: chat.mood, about: chat.playerId, kind: 'chat' };
  if (paid && paid.hostLine === hostLine) {
    if (!paid.accepted) return { mood: 'offended', about: paid.playerId, kind: 'bribe' };
    if (paid.ask === 'spotlight' && state.spotlight) return { mood: 'plotting', about: state.spotlight.target, kind: 'bribe' };
    return { mood: 'greedy', about: paid.playerId, kind: 'bribe' };
  }
  return null;
}

/** How he takes the end of a round. A pet who fails hurts him, and an enemy who does well is an insult. */
function afterwards(state: AiMasterState, out: boolean): Mood {
  const pet = state.targetId === state.favorId, marked = state.targetId === state.grudgeId;
  if (state.outcome === 'skipped') return 'greedy';
  if (state.outcome === 'dodged') return pet ? 'bored' : 'furious';
  if (state.passed) return marked ? 'grudging' : pet ? 'delighted' : 'impressed';
  if (out) return 'farewell';
  return pet ? 'sulking' : 'gloating';
}

export function moodOf(state: AiMasterState | null, out: boolean, here: Here): { mood: Mood; about: string | null } {
  if (!state) return { mood: 'hello', about: null };
  const about = state.targetId || null;
  if (here.busy === 'judging') return { mood: 'judging', about };
  if (here.busy === 'writing') return { mood: 'plotting', about: null };
  const by = aside(state);
  if (by && !here.settled) return by;
  if (state.phase === 'verdict') return { mood: afterwards(state, out), about };
  if (state.phase === 'voting') return { mood: here.settled ? 'waiting' : 'judging', about };
  if (here.settled) return { mood: 'listening', about };
  return { mood: about === state.grudgeId ? 'hunting' : about === state.favorId ? 'teasing' : 'calling', about };
}

/** Changes whenever he has something new to react to. His performance starts over with it. */
export const beatOf = (state: AiMasterState | null) => (state ? [state.round, state.phase, state.targetId, state.hostLine ?? ''].join('|') : 'before');

export function hostScene(room: Pick<RoomState, 'players' | 'aiMasterState'>, meId: string | null, here: Here): HostScene {
  const state = room.aiMasterState ?? null, target = room.players.find((p) => p.id === state?.targetId), friends = toFriends(room.players, meId ?? undefined);
  const { mood, about } = moodOf(state, !!target?.eliminated, here);
  const over = state?.phase === 'verdict';
  return {
    being: state?.being ?? 'showman',
    seats: room.players.map((p, i) => ({
      ...friends[i],
      lives: p.lives ?? STARTING_LIVES,
      out: !!p.eliminated,
      mine: p.id === meId,
      mark: p.eliminated ? null : p.id === state?.favorId ? 'pet' : p.id === state?.grudgeId ? 'marked' : null,
    })),
    onSpot: target?.id ?? null,
    mood,
    about: about === target?.id ? null : about,
    since: beatOf(state),
    hurry: state?.phase === 'announcing' ? here.hurry : 0,
    gone: !over || !target ? null : target.eliminated && state?.passed === false ? 'thrown' : state?.outcome === 'dodged' || state?.outcome === 'skipped' ? 'ran' : null,
  };
}
