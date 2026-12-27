'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { ChallengeWord, LanguageCode, Player, RoomState } from '@/lib/types';
import { LANGUAGE_DECKS, PIDGIN_FEEDBACK, getRandomMathProblem } from '@/lib/gameContent';
import { audioSFX } from '@/lib/audioFeedback';
import {
  speechEngine,
  SpeechError,
  SpeechMatchResult,
  ListenSession,
  MicCapabilities,
  PHONETIC_FALLBACK_LANGUAGES,
} from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import { micStream } from '@/lib/micStream';
import { useAttemptWindow } from '@/hooks/useAttemptWindow';
import MicContentionNotice from './MicContentionNotice';
import { plain } from './room/plain';
import Stage, { Hud, MicButton, stage, titleFont } from './stage/Stage';
import ui from './ui/ui.module.css';

type ArenaStatus = 'idle' | 'listening' | 'matched' | 'failed';

interface VoiceGameControllerProps {
  room: RoomState;
  activePlayer: Player;
  onCompleteTurn: (pointsEarned: number) => void;
}

export default function VoiceGameController({ room, activePlayer, onCompleteTurn }: VoiceGameControllerProps) {
  const [challenge, setChallenge] = useState<ChallengeWord | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(room.turnTimeLimit);
  const [status, setStatus] = useState<ArenaStatus>('idle');
  const [transcript, setTranscript] = useState<string>('');
  const [micVolume, setMicVolume] = useState<number>(0);
  const [scoreEarned, setScoreEarned] = useState<number>(0);
  const [reactionMsg, setReactionMsg] = useState<string>('');
  const [error, setError] = useState<SpeechError | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [caps, setCaps] = useState<MicCapabilities | null>(null);

  // The attempt is the stretch after the tap, not the whole turn: the room's replay
  // recorder runs only while this is open. See attemptWindow.ts.
  useAttemptWindow(activePlayer.id, status === 'listening');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef<ListenSession | null>(null);
  const startInFlightRef = useRef(false);
  const startGenerationRef = useRef(0);
  // The recognition callback is built once per round, so it cannot read timeLeft
  // from state without going stale. Scoring reads this instead.
  const timeLeftRef = useRef<number>(room.turnTimeLimit);

  // Capabilities touch `window`, so they resolve after mount to keep the server
  // and client render identical.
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
    const trap = room.trapWords.find((t) => !t.used);
    if (trap) {
      // Persist immediately, otherwise the next poll hands out the same trap again.
      roomStore.markTrapUsed(room.roomId, trap.id);
      setChallenge({
        id: trap.id,
        word: trap.word,
        phonetic: 'OPPONENT CUSTOM TRAP!',
        translation: `Custom trap set by ${trap.authorName}`,
        language: 'trap',
        type: 'trap',
        difficulty: 'hard',
      });
      return;
    }

    // Only languages we actually have a deck for — a selection can still name
    // one that has been parked (Hausa, Yoruba) or has no deck at all.
    const playable = room.selectedLanguages.filter((lang) => LANGUAGE_DECKS[lang]?.length);
    const availableLangs = playable.length > 0 ? playable : ['english'];

    // Maths is drawn against the languages rather than layered on top of them,
    // so the host's toggle behaves like one more thing in the pot rather than
    // taking over the arena.
    //
    // Until now nothing read `mathEnabled` at all: the lobby wrote it to the
    // room and the picker never looked, so switching Maths on changed nothing
    // and getRandomMathProblem was never called from anywhere.
    const sources: ('math' | LanguageCode)[] = room.mathEnabled
      ? ['math', ...(availableLangs as LanguageCode[])]
      : (availableLangs as LanguageCode[]);
    const chosen = sources[Math.floor(Math.random() * sources.length)];

    if (chosen === 'math') {
      setChallenge(getRandomMathProblem());
      return;
    }

    const deck = LANGUAGE_DECKS[chosen] ?? LANGUAGE_DECKS.english;
    setChallenge(deck[Math.floor(Math.random() * deck.length)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.roomId, room.mathEnabled]);

  // New turn: reset the arena completely.
  useEffect(() => {
    startGenerationRef.current += 1;
    startInFlightRef.current = false;
    setIsStarting(false);
    teardown();
    setStatus('idle');
    setTranscript('');
    setError(null);
    setScoreEarned(0);
    setReactionMsg('');
    setTimeLeft(room.turnTimeLimit);
    timeLeftRef.current = room.turnTimeLimit;
    pickNextChallenge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.activePlayerIndex]);

  // Release the microphone when the arena unmounts.
  useEffect(() => () => {
    startGenerationRef.current += 1;
    startInFlightRef.current = false;
    teardown();
  }, [teardown]);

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
      startGenerationRef.current += 1;
      startInFlightRef.current = false;
      setIsStarting(false);
      teardown();
      setStatus(outcome);

      if (outcome === 'matched') {
        setScoreEarned(Math.round(150 * confidence + Math.max(0, timeLeftRef.current) * 20));
        audioSFX.playChoiSuccess();
        setReactionMsg(PIDGIN_FEEDBACK.success[Math.floor(Math.random() * PIDGIN_FEEDBACK.success.length)]);
      } else {
        setScoreEarned(0);
        audioSFX.playWhaalaFailure();
        setReactionMsg(PIDGIN_FEEDBACK.failure[Math.floor(Math.random() * PIDGIN_FEEDBACK.failure.length)]);
      }
    },
    [teardown]
  );

  const handleStartAttempt = async () => {
    if (!challenge || startInFlightRef.current || status !== 'idle') return;
    const startGeneration = startGenerationRef.current;
    startInFlightRef.current = true;
    setIsStarting(true);

    try {
      setError(null);
      setTranscript('');

      if (isMicMuted) {
        speechEngine.setMuted(false);
        setIsMicMuted(false);
      }

      // Ask for the microphone before starting the clock. A permission prompt
      // that eats four of the eight seconds is the same as losing the round.
      const accessError = await speechEngine.probeMicPermission();
      if (startGeneration !== startGenerationRef.current) return;
      if (accessError) {
        setError(accessError);
        return;
      }

      // A pronunciation challenge is its own answer; maths carries a separate
      // one, so the prompt on screen is the sum rather than the sum and its result.
      const target = challenge.answer ?? challenge.word;

      let startFailed = false;
      const session = speechEngine.listen({
        roomId: room.roomId,
        mode: 'command',
        targetWord: target,
        language: challenge.language,
        onResult: (res: SpeechMatchResult) => {
          setTranscript(res.transcript);
          if (res.isMatch) finishRound('matched', res.confidence);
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
      setTimeLeft(room.turnTimeLimit);
      timeLeftRef.current = room.turnTimeLimit;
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
    } catch (err) {
      setError({
        code: 'unknown',
        message: err instanceof Error ? err.message : 'The microphone could not start. Try again.',
        recoverable: true,
      });
      teardown();
      setStatus('idle');
    } finally {
      if (startGeneration === startGenerationRef.current) {
        startInFlightRef.current = false;
        setIsStarting(false);
      }
    }
  };

  /**
   * Restarts just the listening session with the mic taken off the call.
   *
   * Deliberately does not touch the timer, the SFX, or the analyser — those
   * are already running fine, and a mid-round attempt losing its clock over
   * a mic handover would be a worse bug than the one this fixes.
   */
  const restartWithMicPriority = () => {
    if (!challenge || status !== 'listening') return;
    micStream.setSpeechPriority(true);
    sessionRef.current?.stop();
    // A pronunciation challenge is its own answer; maths carries a separate
    // one, so the prompt on screen is the sum rather than the sum and its result.
    const target = challenge.answer ?? challenge.word;
    sessionRef.current = speechEngine.listen({
      roomId: room.roomId,
      mode: 'command',
      targetWord: target,
      language: challenge.language,
      onResult: (res: SpeechMatchResult) => {
        setTranscript(res.transcript);
        if (res.isMatch) finishRound('matched', res.confidence);
      },
      onError: (err) => {
        setError(err);
        teardown();
        setStatus('idle');
      },
    });
  };

  // Keep the room in the loop — spectators see the prompt and the transcript as
  // it lands, so they can react to the attempt rather than to a waiting screen.
  useEffect(() => {
    if (!challenge) return;
    roomStore.pushLiveState(room.roomId, activePlayer.id, {
      prompt: challenge.word,
      detail: challenge.phonetic ?? challenge.translation,
      progress: 1 - Math.max(0, timeLeft) / room.turnTimeLimit,
      status:
        status === 'matched'
          ? 'GOT IT!'
          : status === 'failed'
          ? 'Missed it'
          : transcript
          ? `heard: "${transcript}"`
          : status === 'listening'
          ? 'listening…'
          : 'about to start',
      good: status === 'matched' ? true : status === 'failed' ? false : undefined,
      attempting: status === 'listening',
    });
  }, [challenge, transcript, status, timeLeft, room.roomId, room.turnTimeLimit, activePlayer.id]);

  const sttUnavailable = caps !== null && (!caps.hasSpeechRecognition || !caps.secureContext);
  const usesPhoneticFallback = challenge ? PHONETIC_FALLBACK_LANGUAGES.has(challenge.language) : false;
  const listening = status === 'listening';
  const over = status === 'matched' || status === 'failed';

  return (
    <Stage game="voice_arena" loud={listening ? micVolume / 100 : 0}>
      <Hud player={activePlayer} sub="Voice Arena" talking={listening && !isMicMuted} time={Math.max(0, timeLeft)} hurry={listening ? 3 : 0}>
        <button
          type="button"
          onClick={toggleMic}
          disabled={isStarting}
          className={ui.round}
          style={isMicMuted ? { background: '#ff6b5e', color: '#10131f' } : undefined}
          title={isMicMuted ? 'Turn your mic on' : 'Mute your mic'}
          aria-label={isMicMuted ? 'Your mic is muted. Turn it on' : 'Mute your mic'}
        >
          {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
      </Hud>

      <div className={stage.middle}>
        {/* Microphone / browser problems, always stated plainly */}
        {(error || sttUnavailable) && !over && (
          <p role="alert" className={ui.alert}>
            {error
              ? error.message
              : !caps?.secureContext
                ? 'The mic only works over HTTPS. Open the game on its https:// link.'
                : 'This browser cannot listen for words. Chrome, Edge and Safari can, or let the room judge this one.'}
          </p>
        )}

        {over ? (
          <>
            <h2 className={`${stage.ask} ${titleFont.className}`}>{plain(reactionMsg)}</h2>
            <div className={stage.numbers}>
              <p>
                <b className={titleFont.className}>+{scoreEarned}</b>
                <small>coins</small>
              </p>
            </div>
            <p className={stage.say}>
              {status === 'matched' ? 'The word was' : 'You needed'} “{challenge?.word}”
            </p>
          </>
        ) : (
          challenge && (
            <>
              <p className={stage.hint}>
                {challenge.type === 'trap' ? 'Somebody set you a trap. Say' : challenge.type === 'math' ? 'Say the answer' : `Say it in ${challenge.language[0].toUpperCase()}${challenge.language.slice(1)}`}
              </p>
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long={challenge.word.length > 26} style={{ color: 'var(--glow)' }}>
                {challenge.word}
              </h2>
              {challenge.phonetic && <p className={stage.say}>{challenge.phonetic}</p>}
              {challenge.translation && challenge.type !== 'math' && <p className={stage.hint}>It means “{challenge.translation}”</p>}
              {usesPhoneticFallback && (
                <p className={stage.hint}>No browser knows this language, so you score on how close you sound in English.</p>
              )}
            </>
          )
        )}
      </div>

      <div className={stage.bottom}>
        {status === 'idle' && (
          <>
            <MicButton label="Start speaking" on={false} busy={isStarting} disabled={!challenge || sttUnavailable} onClick={handleStartAttempt} />
            <p className={stage.say} aria-live="polite">
              {isStarting ? 'Opening your mic' : `Tap the mic. You get ${room.turnTimeLimit} seconds.`}
            </p>
            {/* Honest manual path: for browsers with no speech recognition, and for
                trap words the recogniser will never transcribe. */}
            <button type="button" onClick={() => finishRound('matched', 0.9)} disabled={isStarting} className={ui.link}>
              Mic trouble? The room says you passed
            </button>
          </>
        )}

        {listening && (
          <>
            <MicButton label="Listening" on loud={micVolume / 100} left={timeLeft / room.turnTimeLimit} />
            <p className={stage.say} aria-live="polite">
              {transcript ? `We heard “${transcript}”` : micVolume === 0 ? 'No sound yet. Is the right mic picked?' : 'Say it now'}
            </p>
            <MicContentionNotice active={listening} onClaimPriority={restartWithMicPriority} />
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => finishRound('failed')} className={ui.soft}>
                They missed it
              </button>
              <button type="button" onClick={() => finishRound('matched', 0.9)} className={ui.soft}>
                They got it
              </button>
            </div>
            <p className={ui.small}>The room can judge if the game cannot hear it.</p>
          </>
        )}

        {over && (
          <button type="button" onClick={() => onCompleteTurn(status === 'matched' ? scoreEarned : 0)} className={`${ui.go} ${titleFont.className}`}>
            Carry on
          </button>
        )}
      </div>
    </Stage>
  );
}
