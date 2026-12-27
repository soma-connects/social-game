import list from '@/lib/words/list.json';

/**
 * The dictionary for the browser, so Words can say what a word is worth before it is played.
 * It never changes, so it is built once and kept by the network. Zipped, and unzipped in the browser.
 */
export const dynamic = 'force-static';

export function GET() {
  return new Response(Buffer.from(list.graph, 'base64'), {
    // Not a type that download managers grab.
    headers: { 'content-type': 'application/vnd.voiceparty.words', 'cache-control': 'public, max-age=604800, immutable' },
  });
}
