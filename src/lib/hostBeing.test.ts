import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { beingFor, HOST_CHOICES, isHostChoice, type HostBeing } from './hostBeing';
import { DARK_TONES, HOST_TONES, isReplyMood, REPLY_MOODS } from './hostMoods';
import { MOODS } from '@/components/worlds/host/moods';

const never = () => 0.999, always = () => 0;

describe('who sits at the desk', () => {
  it('is the showman in the first round, whatever the dice say', () => {
    expect(beingFor(1, { lastHeart: true, random: always })).toBe('showman');
  });

  it('is the dark side for anybody on their last heart', () => {
    expect(beingFor(2, { lastHeart: true, lastDark: 1, random: never })).toBe('overlord');
  });

  it('is the dark side now and then for no reason, and never away for long', () => {
    expect(beingFor(2, { lastHeart: false, lastDark: 1, random: always })).toBe('overlord');
    let lastDark = 1, away = 0, longest = 0;
    for (let round = 2; round < 30; round += 1) {
      const dark = beingFor(round, { lastHeart: false, lastDark, random: never }) === 'overlord';
      if (dark) lastDark = round;
      away = dark ? 0 : away + 1;
      longest = Math.max(longest, away);
    }
    expect(longest).toBe(3);
  });

  it('is whoever the room asked for, in every round', () => {
    for (const choice of ['showman', 'overlord'] as HostBeing[])
      for (const round of [1, 2, 9]) for (const random of [never, always]) expect(beingFor(round, { choice, lastHeart: round > 1, lastDark: 1, random })).toBe(choice);
  });

  it('draws once either way, so the rest of the round is not changed by it', () => {
    for (const choice of [undefined, 'surprise', 'showman', 'overlord'] as const) {
      let draws = 0;
      beingFor(1, { choice, lastHeart: false, random: () => ((draws += 1), 0.5) });
      expect(draws).toBe(1);
    }
  });

  it('only takes the choices it offers', () => {
    expect(Object.keys(HOST_CHOICES).every(isHostChoice)).toBe(true);
    for (const x of ['robot', '', null, undefined, 3, 'toString']) expect(isHostChoice(x)).toBe(false);
  });
});

describe('his moods', () => {
  it('are all moods his figure can play, with a voice for each side', () => {
    const known = new Set<string>(MOODS);
    for (const mood of [...Object.keys(REPLY_MOODS), ...Object.keys(HOST_TONES), ...Object.keys(DARK_TONES)]) expect(known.has(mood), mood).toBe(true);
    expect(Object.keys(DARK_TONES).sort()).toEqual(Object.keys(HOST_TONES).sort());
    for (const mood of Object.keys(REPLY_MOODS)) expect(HOST_TONES[mood], mood).toBeTruthy();
  });

  it('refuse a mood nobody wrote', () => {
    expect(isReplyMood('furious')).toBe(true);
    for (const x of ['sleepy', 'toString', null, 4]) expect(isReplyMood(x)).toBe(false);
  });

  it('each have a still picture of both of him, for phones without 3D', () => {
    for (const being of ['showman', 'overlord']) for (const mood of MOODS) expect(existsSync(`public/host/${being}/${mood}.webp`), `${being}/${mood}`).toBe(true);
    for (const choice of Object.keys(HOST_CHOICES)) expect(existsSync(`public/host/${choice}.webp`), choice).toBe(true);
  });
});
