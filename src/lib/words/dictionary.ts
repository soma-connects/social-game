/**
 * The dictionary: a graph of arrows, packed by tools/words/pack.mjs. Both the server and the browser
 * hand it the same bytes. Until then every word is unknown.
 */
let graph = new Uint32Array(2);

export const hasWords = () => graph.length > 2;
export const useGraph = (bytes: ArrayBuffer) => {
  graph = new Uint32Array(bytes);
};

/** The arrow for a letter (0 to 25) out of a place in the graph, or nought. */
export function arrow(at: number, letter: number): number {
  if (!at) return 0;
  for (; ; at += 1) {
    const a = graph[at];
    if ((a & 31) === letter) return a;
    if (a & 32) return 0;
  }
}
export const arrowAt = (i: number) => graph[i];
export const common = (a: number) => (a >> 6) & 3;

/** 0 is not a word. Otherwise how common it is: 3 everyday, 2 well known, 1 rare. */
export function known(word: string): number {
  let at = 1;
  let a = 0;
  for (let i = 0; i < word.length; i += 1) {
    a = arrow(at, word.charCodeAt(i) - 97);
    if (!a) return 0;
    at = a >>> 8;
  }
  return common(a);
}
