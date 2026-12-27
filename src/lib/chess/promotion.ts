export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

/** Hears the choice said aloud, in the words people really use for the pieces. */
export function spokenPromotion(text: string): PromotionPiece | null {
  const said = text.toLowerCase();
  if (/\bqueen\b/.test(said)) return 'q';
  if (/\b(rook|castle|tower)\b/.test(said)) return 'r';
  if (/\bbishop\b/.test(said)) return 'b';
  if (/\b(knight|night|horse)\b/.test(said)) return 'n';
  return null;
}
