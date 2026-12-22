import { beforeEach, describe, expect, it, vi } from 'vitest';

const stream = vi.hoisted(() => ({ opts: null as any }));
vi.mock('./streamingSpeech', () => ({
  isStreamingSupported: () => true,
  startStreamingRecognition: async (opts: any) => {
    stream.opts = opts;
    return { provider: 'deepgram', stop: () => {} };
  },
}));
vi.mock('./micStream', () => ({ micStream: { setMuted: () => {} }, isMobileAudioPlatform: () => false }));

import { speechEngine } from './speechService';

describe('utterances from the streaming recogniser', () => {
  let results: any[];
  beforeEach(() => {
    results = [];
    speechEngine.listen({
      roomId: 'R', targetWord: '', language: 'en-US', keyterms: ['Emeka'],
      onResult: (r) => results.push(r), onError: () => {},
    });
  });
  const last = () => results[results.length - 1];

  it('starts afresh after each pause, while the transcript keeps growing', () => {
    expect(stream.opts.keyterms).toEqual(['Emeka']);
    stream.opts.onTranscript('Emeka', false, false);
    expect(last()).toMatchObject({ utterance: 'Emeka', isFinal: false });
    stream.opts.onTranscript('Emeka', true, true);
    stream.opts.onTranscript('2', true, true);
    expect(last()).toMatchObject({ utterance: '2', transcript: 'Emeka 2', isFinal: true });
  });

  it('joins pieces of one sentence, and hears a pause that carries no words', () => {
    stream.opts.onTranscript('Emeka', true, false);
    stream.opts.onTranscript('to', false, false);
    stream.opts.onTranscript('2', true, false);
    expect(last()).toMatchObject({ utterance: 'Emeka 2', isFinal: false });
    stream.opts.onTranscript('', false, true);
    expect(last()).toMatchObject({ utterance: 'Emeka 2', isFinal: true });
    stream.opts.onTranscript('Musa', false, false);
    expect(last()).toMatchObject({ utterance: 'Musa' });
  });
});
