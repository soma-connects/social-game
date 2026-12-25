import { useSyncExternalStore } from 'react';

/** How this browser draws the lobby. `auto` is 3D, unless the device cannot manage it. */
export type LobbyLook = 'auto' | '3d' | 'pictures';

const KEY = 'voice_party_lobby_look';
const listeners = new Set<() => void>();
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
  try {
    if (remember) localStorage.setItem(KEY, look);
  } catch {
    /* private mode: it lasts until the page is closed */
  }
  listeners.forEach((tell) => tell());
};

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

export const useLobbyLook = () => useSyncExternalStore(subscribe, read, () => 'auto' as LobbyLook);

/** A phone with very little memory, or one asking to save data, starts with the pictures. */
export const isLightDevice = (device: Partial<Navigator> & { deviceMemory?: number; connection?: { saveData?: boolean } }) =>
  (device.deviceMemory ?? 8) <= 2 || device.connection?.saveData === true;
