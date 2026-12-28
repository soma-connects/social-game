import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startingVoiceState } from './chess/voiceChess';
import { BRIEFINGS } from './miniGameBriefings';

/**
 * The game is for anybody, so its own words belong to no one country. Slang and
 * names from a single place crept in while it was being written, and read as put
 * on. What a player types, or says, is of course up to them.
 */
const LOCAL = /\b(wahala|abeg|oga|naija|nigeria|nigerian|lagos|abuja|nollywood|jollof|danfo|okada|molue|suya|garri|egusi|sabi|wetin|una|dey|no dey|e don|omo|shey|oya|chai|gbege|sapa|japa|ashewo|yoruba|igbo|hausa|pidgin|naira|afrobeats?|burna|wizkid|davido|bola|chidi|oluwaseun|efe|emeka|tunde|ngozi|amaka|sisi|agbada|sade|bayo|kemi|zainab)\b/i;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'zz-preview' || name === 'admin' ? [] : files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

/** Everything in quotes or between tags, without comments, class names or code. */
const words = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .match(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|>[^<>{}]+</g) ?? [];

describe('the words of the game', () => {
  it('belong to no one country', () => {
    const found = files('src').flatMap((path) => words(readFileSync(path, 'utf8')).filter((x) => /\s|^.{1,2}[A-Z]/.test(x) && LOCAL.test(x)).map((x) => `${path}: ${x.slice(0, 90)}`));
    expect(found).toEqual([]);
  });
});

describe('the Voice Chess rules card', () => {
  it('names a piece that is really on the board', () => {
    const [, name] = /“(\w+), go to/.exec(BRIEFINGS.chess.steps.concat(BRIEFINGS.chess.tip ?? []).join(' '))!;
    expect(Object.values(startingVoiceState('cosmic').names).flatMap((side) => Object.values(side).map((piece) => piece.name))).toContain(name);
  });
});
