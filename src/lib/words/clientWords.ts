import { hasWords, useGraph } from './dictionary';

let coming: Promise<void> | null = null;

/** Fetches the dictionary once for this visit. */
export function fetchWords(): Promise<void> {
  if (hasWords()) return Promise.resolve();
  coming ??= (async () => {
    const res = await fetch('/api/words');
    if (!res.ok) throw new Error(`dictionary: ${res.status}`);
    useGraph(await unzip(res));
  })().catch((error) => {
    coming = null;
    throw error;
  });
  return coming;
}

async function unzip(file: Response): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== 'undefined') return new Response(file.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
  return gunzipSync(new Uint8Array(await file.arrayBuffer())).slice().buffer as ArrayBuffer;
}
