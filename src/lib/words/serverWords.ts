import { gunzipSync } from 'node:zlib';
import { hasWords, useGraph } from './dictionary';

/** Loads the dictionary on the server, the first time a word game needs it. */
export async function loadWords(): Promise<void> {
  if (hasWords()) return;
  const { graph } = (await import('./list.json')).default;
  const bytes = gunzipSync(Buffer.from(graph, 'base64'));
  useGraph(new Uint8Array(bytes).buffer);
}
