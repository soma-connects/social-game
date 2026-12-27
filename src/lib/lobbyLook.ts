import { useSyncExternalStore } from 'react';

/** How this browser draws the lobby. `auto` is 3D, unless the device cannot manage it. */
export type LobbyLook = 'auto' | '3d' | 'pictures';

const KEY = 'voice_party_lobby_look';
const listeners = new Set<() => void>();

/** The lobby, the mini-games and the main board are judged apart: a lobby that crawls says little about the board. */
export type Place = 'lobby' | 'games' | 'board';
/** Where 3D turned out to be too slow, until the page is closed. */
const slow = new Set<Place>();
let current: LobbyLook | null = null;

const read = (): LobbyLook => {
  if (current) return current;
  try {
    const saved = localStorage.getItem(KEY);
    current = saved === '3d' || saved === 'pictures' ? saved : 'auto';
  } catch {
    current = 'auto';
  }
  return current;
};

/** `remember` is for what the player chose. Anything else lasts until the page is closed. */
export const setLobbyLook = (look: LobbyLook, remember = true) => {
  current = look;
  // Asked for by name, so every place gets another chance.
  if (look === '3d') slow.clear();
  try {
    if (remember) localStorage.setItem(KEY, look);
  } catch {
    /* private mode: it lasts until the page is closed */
  }
  listeners.forEach((tell) => tell());
};

export const markSlow = (place: Place) => {
  slow.add(place);
  listeners.forEach((tell) => tell());
};

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

export const useLobbyLook = () => useSyncExternalStore(subscribe, read, () => 'auto' as LobbyLook);

/** Why this place is drawn without 3D: the player chose that, the device is a light one, or it was too slow. Null if it is not. */
export type WhyFlat = 'chosen' | 'light' | 'slow' | null;
export const whyFlat = (look: LobbyLook, tooSlow: boolean, light: boolean): WhyFlat =>
  look === 'pictures' ? 'chosen' : look === '3d' ? null : light ? 'light' : tooSlow ? 'slow' : null;
export const useWhyFlat = (place: Place): WhyFlat => {
  const look = useLobbyLook(), tooSlow = useSyncExternalStore(subscribe, () => slow.has(place), () => false);
  return whyFlat(look, tooSlow, typeof navigator !== 'undefined' && isLightDevice(navigator));
};

/** A phone with very little memory, or one asking to save data, starts with the pictures. */
export const isLightDevice = (device: Partial<Navigator> & { deviceMemory?: number; connection?: { saveData?: boolean } }) =>
  (device.deviceMemory ?? 8) <= 2 || device.connection?.saveData === true;
