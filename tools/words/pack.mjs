/**
 * Packs the word list of the skill-games project for the server.
 *
 *   node tools/words/pack.mjs "<gaming-skill-test>/words/list.js"
 *
 * The list is a graph of arrows, one 32-bit number each: the letter in the low five bits, "last arrow
 * from here" in bit 5, how common the word that ends here is in bits 6 and 7, and where to go next in
 * the rest. It is kept zipped inside a JSON file so the server bundle always carries it along.
 * Where the words come from: src/lib/words/WORDS-LICENCE.txt.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const graph = Buffer.from(readFileSync(process.argv[2], 'utf8').match(/WORD_LIST\s*=\s*"([^"]+)"/)[1], 'base64');
const zipped = gzipSync(graph, { level: 9 });
writeFileSync('src/lib/words/list.json', JSON.stringify({ graph: zipped.toString('base64') }));
console.log(graph.length / 4, 'arrows,', Math.round(zipped.length / 1024), 'KB zipped');
