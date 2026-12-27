import { useEffect, useState } from 'react';

/** Reads the cards that lib/server/seal.ts locked for this browser's player. */
export async function openHand(roomId: string, token: string, sealed: string): Promise<number[]> {
  const key = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hand:${roomId}:${token}`));
  const all = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
  const locked = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
  const text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, locked, all.subarray(12)));
  return text ? text.split(',').map(Number) : [];
}

/**
 * The state of a table together with our own cards in it. They are only ever handed over as a pair:
 * a move and the hand it left us with, never a new move with old cards.
 */
export function useHand<S extends { seq: number; sealed: Record<string, string> }>(state: S | null | undefined, roomId: string, playerId: string, token: string | null): { state: S; hand: number[] | null } | null {
  const [pair, setPair] = useState<{ state: S; hand: number[] | null } | null>(null);
  const sealed = state?.sealed[playerId];
  useEffect(() => {
    if (!state) return setPair(null);
    if (!sealed || !token) return setPair({ state, hand: null });
    let gone = false;
    openHand(roomId, token, sealed).then(
      (hand) => gone || setPair({ state, hand }),
      (error) => {
        console.warn('Could not read our own hand:', error);
        if (!gone) setPair({ state, hand: null });
      }
    );
    return () => {
      gone = true;
    };
    // The room is handed over again whenever anything in it changes, so what counts is which move this is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.seq, sealed, roomId, playerId, token, !state]);
  return pair;
}
