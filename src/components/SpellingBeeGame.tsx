'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { ChallengeWord, Player, RoomState } from '@/lib/types';
import { micStream } from '@/lib/micStream';
import MicContentionNotice from './MicContentionNotice';
import { LANGUAGE_DECKS } from '@/lib/gameContent';
import { audioSFX } from '@/lib/audioFeedback';
import { aiGameMaster } from '@/lib/aiGameMaster';
import {
  speechEngine,
  SpeechError,
  SpeechMatchResult,
  ListenSession,
  MicCapabilities,
} from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import Stage, { Hud, MicButton, stage, titleFont } from './stage/Stage';
import g from './stage/games.module.css';
import ui from './ui/ui.module.css';

type ArenaStatus = 'idle' | 'reading' | 'listening' | 'matched' | 'failed';

interface SpellingBeeGameProps {
  room: RoomState;
  activePlayer: Player;
  onCompleteTurn: (pointsEarned: number) => void;
}

export default function SpellingBeeGame({ room, activePlayer, onCompleteTurn }: SpellingBeeGameProps) {
  const [challenge, setChallenge] = useState<ChallengeWord | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(room.turnTimeLimit + 5); // extra 5s for reading
  const [status, setStatus] = useState<ArenaStatus>('idle');
  const [transcript, setTranscript] = useState<string>('');
  const [micVolume, setMicVolume] = useState<number>(0);
  const [scoreEarned, setScoreEarned] = useState<number>(0);
  const [error, setError] = useState<SpeechError | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [caps, setCaps] = useState<MicCapabilities | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef<ListenSession | null>(null);
  const timeLeftRef = useRef<number>(room.turnTimeLimit + 5);
  
  // Track transcripts across Speech API session restarts
  const fullTranscriptRef = useRef('');
  const lastSessionTranscriptRef = useRef('');

  useEffect(() => {
    setCaps(speechEngine.getCapabilities());
    setIsMicMuted(speechEngine.getIsMicMuted());
  }, []);

  const teardown = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    sessionRef.current?.stop();
    sessionRef.current = null;
    speechEngine.stopAudioAnalyser();
    setMicVolume(0);
  }, []);

  const pickNextChallenge = useCallback(() => {
    const deck = LANGUAGE_DECKS.spelling_bee ?? LANGUAGE_DECKS.english;
    setChallenge(deck[Math.floor(Math.random() * deck.length)]);
  }, []);

  useEffect(() => {
    teardown();
    setStatus('idle');
    setTranscript('');
    setError(null);
    setScoreEarned(0);
    const time = room.turnTimeLimit + 5;
    setTimeLeft(time);
    timeLeftRef.current = time;
    pickNextChallenge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.activePlayerIndex]);

  useEffect(() => teardown, [teardown]);

  const toggleMic = () => {
    const muted = speechEngine.toggleMicMute();
    setIsMicMuted(muted);
    if (muted && status === 'listening') {
      teardown();
      setStatus('idle');
    }
  };

  const finishRound = useCallback(
    (outcome: 'matched' | 'failed', confidence = 0) => {
      teardown();
      setStatus(outcome);

      if (outcome === 'matched') {
        setScoreEarned(Math.round(200 * confidence + Math.max(0, timeLeftRef.current) * 20));
        audioSFX.playChoiSuccess();
      } else {
        setScoreEarned(0);
        audioSFX.playWhaalaFailure();
      }
    },
    [teardown]
  );

  const readWordAndListen = async () => {
    if (!challenge) return;
    setStatus('reading');
    
    // Use the existing aiGameMaster to read the word since it handles the PCM audio decoding correctly.
    // We add a 2 second timeout since the browser TTS fallback or Gemini TTS might not give a clean callback,
    // and we don't want to get stuck. But ideally we just trigger it and start listening immediately so we don't hold up the game.
    aiGameMaster.speak(`Your word is: ${challenge.word}. I repeat, ${challenge.word}.`);
    
    // Give it 3.5 seconds to read before we start listening
    await new Promise(r => setTimeout(r, 3500));
    
    startListening();
  };

  const startListening = async () => {
    if (!challenge) return;
    setError(null);
    setTranscript('');

    if (isMicMuted) {
      speechEngine.setMuted(false);
      setIsMicMuted(false);
    }

    const accessError = await speechEngine.probeMicPermission();
    if (accessError) {
      setError(accessError);
      return;
    }
    
    let startFailed = false;
    const session = speechEngine.listen({
      roomId: room.roomId,
      mode: 'command',
      targetWord: challenge.word,
      language: 'en-US',
      onResult: (res: SpeechMatchResult) => {
        // If the new transcript is shorter or empty, it means the speech engine restarted a new session
        if (res.transcript.length < lastSessionTranscriptRef.current.length) {
           fullTranscriptRef.current += ' ' + lastSessionTranscriptRef.current;
        }
        lastSessionTranscriptRef.current = res.transcript;
        
        const combined = (fullTranscriptRef.current + ' ' + res.transcript).trim();
        setTranscript(combined);
        
        const t = combined.replace(/[^a-zA-Z]/g, '').toLowerCase();
        const w = challenge.word.replace(/[^a-zA-Z]/g, '').toLowerCase();
        
        if (t.includes(w)) {
           finishRound('matched', 1.0);
        } else if (res.isMatch) {
           finishRound('matched', res.confidence);
        }
      },
      onError: (err) => {
        startFailed = true;
        setError(err);
        teardown();
        setStatus('idle');
      },
    });

    if (startFailed) return;

    sessionRef.current = session;
    setStatus('listening');
    audioSFX.playStreetVendorBell();

    speechEngine.startAudioAnalyser(
      (vol) => setMicVolume(vol),
      (err) => setError(err)
    );

    timerRef.current = setInterval(() => {
      const next = timeLeftRef.current - 1;
      timeLeftRef.current = next;
      setTimeLeft(next);

      if (next <= 0) {
        finishRound('failed');
        return;
      }
      audioSFX.playTimerTick(next <= 3);
    }, 1000);
  };

  /**
   * Restarts just the listening session with the mic taken off the call.
   *
   * Leaves the timer, SFX and analyser alone, and keeps the accumulated
   * transcript refs as they are — the player is mid-word, not starting over.
   */
  const restartWithMicPriority = () => {
    if (!challenge || status !== 'listening') return;
    micStream.setSpeechPriority(true);
    sessionRef.current?.stop();
    sessionRef.current = speechEngine.listen({
      roomId: room.roomId,
      mode: 'command',
      targetWord: challenge.word,
      language: 'en-US',
      onResult: (res: SpeechMatchResult) => {
        if (res.transcript.length < lastSessionTranscriptRef.current.length) {
          fullTranscriptRef.current += ' ' + lastSessionTranscriptRef.current;
        }
        lastSessionTranscriptRef.current = res.transcript;

        const combined = (fullTranscriptRef.current + ' ' + res.transcript).trim();
        setTranscript(combined);

        const t = combined.replace(/[^a-zA-Z]/g, '').toLowerCase();
        const w = challenge.word.replace(/[^a-zA-Z]/g, '').toLowerCase();

        if (t.includes(w)) {
          finishRound('matched', 1.0);
        } else if (res.isMatch) {
          finishRound('matched', res.confidence);
        }
      },
      onError: (err) => {
        setError(err);
        teardown();
        setStatus('idle');
      },
    });
  };

  useEffect(() => {
    if (!challenge) return;
    roomStore.pushLiveState(room.roomId, activePlayer.id, {
      prompt: "Spelling Bee",
      detail: status === 'reading' ? 'Listening to the word...' : 'Spell the word!',
      progress: 1 - Math.max(0, timeLeft) / (room.turnTimeLimit + 5),
      status:
        status === 'matched'
          ? 'GOT IT!'
          : status === 'failed'
          ? 'Missed it'
          : transcript
          ? `heard: "${transcript}"`
          : status === 'listening'
          ? 'listening…'
          : status === 'reading'
          ? 'Reading the word...'
          : 'about to start',
      good: status === 'matched' ? true : status === 'failed' ? false : undefined,
    });
  }, [challenge, transcript, status, timeLeft, room.roomId, room.turnTimeLimit, activePlayer.id]);

  const sttUnavailable = caps !== null && (!caps.hasSpeechRecognition || !caps.secureContext);
  const listening = status === 'listening';
  const over = status === 'matched' || status === 'failed';
  // Letters come back as "C A T" or run together; either way each one gets a cell.
  const heard = transcript.replace(/[^a-z]/gi, '').slice(-24);

  return (
    <Stage game="spelling_bee" loud={listening ? micVolume / 100 : 0}>
      <Hud player={activePlayer} sub="Spelling Bee" talking={listening && !isMicMuted} time={Math.max(0, timeLeft)} hurry={listening ? 3 : 0}>
        <button
          type="button"
          onClick={toggleMic}
          className={ui.round}
          style={isMicMuted ? { background: '#ff6b5e', color: '#10131f' } : undefined}
          aria-label={isMicMuted ? 'Your mic is muted. Turn it on' : 'Mute your mic'}
          title={isMicMuted ? 'Turn your mic on' : 'Mute your mic'}
        >
          {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
      </Hud>

      <div className={stage.middle}>
        {(error || sttUnavailable) && (
          <p role="alert" className={ui.alert}>
            {error?.message || 'This browser cannot listen for letters. Chrome, Edge and Safari can.'}
          </p>
        )}

        {status === 'idle' && (
          <>
            <h2 className={`${stage.ask} ${titleFont.className}`}>Ready to spell?</h2>
            <p className={stage.say}>You hear a word. Say it back one letter at a time.</p>
            <Comb word="abc" tone="empty" />
          </>
        )}
        {status === 'reading' && (
          <>
            <Volume2 className="h-14 w-14 animate-pulse" />
            <h2 className={`${stage.ask} ${titleFont.className}`}>Listen for your word</h2>
          </>
        )}
        {listening && (
          <>
            <h2 className={`${stage.ask} ${titleFont.className}`}>Spell it</h2>
            <Comb word={heard || '   '} tone={heard ? undefined : 'empty'} />
          </>
        )}
        {over && (
          <>
            <h2 className={`${stage.ask} ${titleFont.className}`}>{status === 'matched' ? 'Perfect spelling' : 'Out of time'}</h2>
            <Comb word={challenge?.word ?? ''} tone={status === 'matched' ? 'good' : 'bad'} />
            <p className={stage.say}>{status === 'matched' ? `+${scoreEarned} coins` : 'That is how you spell it.'}</p>
          </>
        )}
      </div>

      <div className={stage.bottom}>
        {status === 'idle' && !sttUnavailable && (
          <button type="button" onClick={readWordAndListen} className={`${ui.go} ${titleFont.className}`}>
            Hear my word
          </button>
        )}
        {listening && (
          <>
            <MicButton label="Listening" on loud={micVolume / 100} left={timeLeft / (room.turnTimeLimit + 5)} />
            <MicContentionNotice active={listening} onClaimPriority={restartWithMicPriority} />
          </>
        )}
        {(over || sttUnavailable) && (
          <button type="button" onClick={() => onCompleteTurn(scoreEarned)} className={`${ui.go} ${titleFont.className}`}>
            {over ? 'Carry on' : 'Skip this turn'}
          </button>
        )}
      </div>
    </Stage>
  );
}

/** A word in honeycomb, a cell to a letter. Long ones get smaller cells rather than a second screen. */
function Comb({ word, tone }: { word: string; tone?: 'good' | 'bad' | 'empty' }) {
  return (
    <p className={`${g.comb} ${titleFont.className}`} aria-label={word.trim() || undefined} style={{ '--w': word.length > 9 ? '42px' : '58px' } as React.CSSProperties}>
      {[...word].map((letter, i) => (
        <i key={i} data-tone={tone} aria-hidden="true">
          {letter}
        </i>
      ))}
    </p>
  );
}
