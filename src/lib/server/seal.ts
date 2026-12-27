import { createCipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Locks a player's own cards so that only their browser can read them.
 *
 * Everybody in the room receives the same room document the moment it changes, so a hand cannot
 * simply be put in it. It is put in locked, with a key made from the secret token that only that
 * player's browser holds. That way everybody's cards arrive together with the move that changed
 * them, and nobody has to ask the server for their own. Opened by lib/table/openHand.ts.
 */
export function sealHand(roomId: string, token: string, cards: number[]): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(`hand:${roomId}:${token}`).digest(), iv);
  return Buffer.concat([iv, cipher.update(cards.join(',')), cipher.final(), cipher.getAuthTag()]).toString('base64');
}
