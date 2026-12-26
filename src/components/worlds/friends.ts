import type { Player } from '@/lib/types';
import { AVATARS } from '@/lib/gameContent';
import type { Friend } from '../lobby/arcade/studio';

/** The room's players as the 3D scenes know them. */
export const toFriends = (players: Player[], meId?: string): Friend[] =>
  players.map((p) => ({
    id: p.id,
    name: p.id === meId ? 'You' : p.name,
    color: p.avatar.color || '#ffd166',
    face: (AVATARS.find((a) => a.id === p.avatar.id) ?? p.avatar).faceUrl,
    team: null,
    away: p.connected === false,
  }));
