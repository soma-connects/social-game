/**
 * Waits for the typefaces that are about to be painted into a picture. It never fails.
 *
 * Each list is what `font.style.fontFamily` gives: the typeface itself, and
 * after it a stand-in that Next makes out of Arial. Android has no Arial. Asked
 * for the whole list, a browser there reports an error although the typeface is
 * ready, and for a while that kept every Android phone from seeing any 3D. So
 * only the first name of each list counts, and one that cannot be fetched is no
 * reason to stop either: the words are then painted in whatever there is.
 *
 * `longest` is for whoever would rather go on than wait, in milliseconds.
 * Answers whether there was anything to wait for.
 */
export async function lettering(lists: string[], longest?: number, fonts: Pick<FontFaceSet, 'check' | 'load'> | undefined = document.fonts): Promise<boolean> {
  const wanted = lists.map((list) => `800 60px ${list.split(',')[0].trim()}`);
  if (!fonts || wanted.every((font) => fonts.check(font))) return false;
  const all = Promise.allSettled(wanted.map((font) => fonts.load(font)));
  await (longest === undefined ? all : Promise.race([all, new Promise((next) => setTimeout(next, longest))]));
  return true;
}
