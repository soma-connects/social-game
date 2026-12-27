/** Event text without the emoji the server puts in it, which every phone draws differently. */
export const plain = (text: string) =>
  text
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
