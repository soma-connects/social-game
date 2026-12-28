import type { RoomState } from '@/lib/types';
import type { GameModeId } from '../ModeSetupModal';

type RoomType = NonNullable<RoomState['roomType']>;

/** Which model, world and picture a game has. */
export type ArtId = 'board' | 'chess' | 'dare' | 'ludo' | 'whot' | 'words' | 'ai' | 'team' | 'cup';

export interface Game {
  id: ArtId;
  /** What the setup sheet launches. The tournament has a page of its own instead. */
  mode: GameModeId | null;
  name: string;
  line: string;
  fact: string;
  /** People the server insists on before it will start. */
  needs: number;
  /** Floods the whole lobby. */
  room: string;
  /** Lights the pad, and colours the Play button. */
  glow: string;
  /** The second light. */
  also: string;
}

/** The pads in the arcade, in the order they stand round the ring. */
export const GAMES: Game[] = [
  { id: 'board', mode: 'board', name: 'Board Game', line: 'Win voice games, roll the dice, race across the galaxy.', fact: '2 to 6 players', needs: 1, room: '#1a2280', glow: '#ffd166', also: '#8f6bff' },
  { id: 'chess', mode: 'chess', name: 'Chess', line: 'Call a piece by name and watch it move.', fact: '1, 2 or 4 players', needs: 1, room: '#055673', glow: '#5be7ff', also: '#8a6bff' },
  { id: 'dare', mode: 'truth_or_dare', name: 'Truth or Dare', line: 'Spin the wheel. Own up, or do it.', fact: '2 to 6 players', needs: 2, room: '#860f58', glow: '#ff9bcb', also: '#a45cff' },
  { id: 'ludo', mode: 'ludo', name: 'Ludo', line: 'Four colours, one dice, no mercy.', fact: '1 to 4 players', needs: 1, room: '#0b6a4c', glow: '#8dffba', also: '#24b8ff' },
  { id: 'whot', mode: 'whot', name: 'Whot', line: 'Match the shape, send them to market, check up.', fact: '1 to 6 players', needs: 1, room: '#560c2c', glow: '#ffc95c', also: '#ff6f8b' },
  { id: 'words', mode: 'words', name: 'Words', line: 'Seven letters, one board, and a rival to outspell.', fact: '1 to 4 players', needs: 1, room: '#0a5560', glow: '#7ef0dc', also: '#ffc95c' },
  { id: 'ai', mode: 'ai_master', name: 'AI Game Master', line: 'He calls you out by name. Beware his dark side.', fact: '2 to 6 players', needs: 2, room: '#4a1ba8', glow: '#cdaeff', also: '#4de8ff' },
  { id: 'team', mode: 'team_battle', name: 'Team Battle', line: 'Two crews. Loudest and fastest wins.', fact: '2 to 6 players', needs: 2, room: '#8a1a30', glow: '#ffab8c', also: '#6a5cff' },
  { id: 'cup', mode: null, name: 'Tournament', line: 'Knockout chess for one trophy. Free to enter.', fact: 'Up to 8 players', needs: 1, room: '#86500a', glow: '#ffd55e', also: '#ff7a3d' },
];

const LAST_PLAYED: Partial<Record<RoomType, ArtId>> = {
  chess: 'chess',
  truth_or_dare: 'dare',
  ludo: 'ludo',
  whot: 'whot',
  words: 'words',
  ai_master: 'ai',
  team_battle: 'team',
};

/** The pad to open on: whatever the room played last, or the Board Game for a new one. */
export const firstPad = (roomType?: RoomType) => {
  const id = (roomType && LAST_PLAYED[roomType]) ?? 'board';
  return GAMES.findIndex((game) => game.id === id);
};

/** Any whole number, brought back onto the ring. */
export const onRing = (i: number) => ((i % GAMES.length) + GAMES.length) % GAMES.length;

export interface Frame {
  /** Words underneath rather than beside. */
  tall: boolean;
  low: boolean;
  /** Pixels for one step of the arcade. */
  unit: number;
  /** Where the middle of the chosen game sits. */
  x: number;
  y: number;
}

/**
 * Where the game stands on this screen, for the 3D arcade and its pictures alike.
 *
 * `top` is where the header ends and `floor` is where the words begin. On a
 * phone the game is made as large as the space between them allows.
 */
export const frameArcade = (width: number, height: number, top: number, floor: number): Frame => {
  const low = height < 480;
  const tall = !low && (width < 760 || width <= height);
  return {
    tall,
    low,
    unit: tall ? Math.max(40, Math.min(width / 3.35, (floor - top) / 3.75)) : height / (low ? 3.9 : 4.9),
    x: width * (tall ? 0.5 : low ? 0.7 : 0.67),
    y: tall ? (top + floor) / 2 + 2 : height / 2,
  };
};
