'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { Player, RoomState, TriviaState } from '@/lib/types';
import { audioSFX } from '@/lib/audioFeedback';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { speechEngine, SpeechError, ListenSession, MicCapabilities } from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import { micStream } from '@/lib/micStream';
import MicContentionNotice from './MicContentionNotice';
import { title } from './worlds/fonts';
import type { Beat } from './worlds/quiz/openQuiz';
import QuizView from './worlds/quiz/QuizView';
import s from './worlds/worlds.module.css';

interface TriviaShowdownGameProps {
  room: RoomState;
  activePlayer: Player;
  onCompleteTurn: (pointsEarned: number) => void;
}

/** Long enough to read the question and decide whether you know it. */
const READING_SECONDS = 18;
/**
 * The window after buzzing. Still short — buzzing is a commitment — but not so
 * short that the connection to the speech service eats it: that takes two to
 * three seconds, and eight left a player about five to answer in.
 */
const ANSWER_SECONDS = 12;
/** Extra time when nothing at all has been heard, so a silent mic gets one more go. */
const RETRY_SECONDS = 8;
/**
 * How long the transcript has to stand still before it is taken as the answer.
 *
 * Grading the first segment the recogniser calls final marked half-said answers
 * wrong, and a fixed pause after speech ends made every answer feel slow. This
 * waits for the words to stop changing instead.
 */
const SETTLE_MS = 1400;
/** After a final segment, when the recogniser itself has decided the speaker is done. */
const SETTLE_AFTER_FINAL_MS = 600;
/** Listening with nothing heard for this long earns a hint. */
const QUIET_HINT_MS = 4000;

export default function TriviaShowdownGame({
  room,
  activePlayer,
  onCompleteTurn,
}: TriviaShowdownGameProps) {
  const triviaState = room.triviaState as TriviaState | null | undefined;

  const [status, setStatus] = useState<
    'loading' | 'asking' | 'buzzed' | 'listening' | 'evaluating' | 'correct' | 'wrong'
  >('loading');
  const [transcript, setTranscript] = useState<string>('');
  const [textInput, setTextInput] = useState<string>('');
  const [timeLeft, setTimeLeft] = useState<number>(READING_SECONDS);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [caps, setCaps] = useState<MicCapabilities | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef<ListenSession | null>(null);
  const isEvaluatedRef = useRef(false);
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retriedRef = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [quiet, setQuiet] = useState(false);

  // Initialize Speech Capabilities
  useEffect(() => {
    setCaps(speechEngine.getCapabilities());
    setIsMicMuted(speechEngine.getIsMicMuted());
  }, []);

  // Request trivia question from server if missing
  useEffect(() => {
    if (!triviaState && room.roomId) {
      roomStore.send(room.roomId, { action: 'trivia_generate' }).catch(console.error);
    } else if (triviaState && status === 'loading') {
      setStatus('asking');
      aiGameMaster.speak(`Trivia Question: ${triviaState.question}`);
    }
  }, [triviaState, room.roomId, status]);

  // Teardown speech and timer
  const teardown = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (settleRef.current) {
      clearTimeout(settleRef.current);
      settleRef.current = null;
    }
    sessionRef.current?.stop();
    sessionRef.current = null;
    speechEngine.stopAudioAnalyser();
  }, []);

  useEffect(() => teardown, [teardown]);

  /**
   * Submits the spoken answer for grading.
   *
   * The comparison happens on the server. It has to: the answer is no longer
   * sent to the client before the reveal, because every browser in the room
   * subscribes to the same room document and could simply read it. A client
   * that grades itself can also just declare that it won.
   */
  const handleEvaluate = useCallback(
    async (userAnswer: string) => {
      if (isEvaluatedRef.current || !triviaState) return;
      isEvaluatedRef.current = true;
      teardown();
      setStatus('evaluating');

      const result = await roomStore.send(room.roomId, {
        action: 'trivia_answer',
        answerText: userAnswer,
      });

      const correct = result.isCorrect === true;
      const answer = typeof result.answer === 'string' ? result.answer : '';

      if (correct) {
        setStatus('correct');
        audioSFX.playChoiSuccess();
        aiGameMaster.speak('That is correct!');
        setTimeout(() => onCompleteTurn(100), 3000);
      } else {
        setStatus('wrong');
        audioSFX.playWhaalaFailure();
        aiGameMaster.speak(
          answer ? `Sorry, that's incorrect. The correct answer was ${answer}.` : "Sorry, that's incorrect."
        );
        setTimeout(() => onCompleteTurn(0), 3000);
      }
    },
    [triviaState, teardown, onCompleteTurn, room.roomId]
  );

  // What the timer needs to read when it fires, without depending on it.
  //
  // This countdown used to list `transcript`, `textInput` and `handleEvaluate`
  // as dependencies, and every one of them changes while the player is
  // answering: speech recognition reports interim results several times a
  // second, and typing changes the input on every keystroke. Each change tore
  // the interval down and started a fresh 1000ms one, so the tick never came
  // round — the clock sat still for exactly as long as somebody kept talking,
  // which is to say for the whole question.
  //
  // Same fix the roast countdown and the voice arena already use: the effect
  // depends on `status` alone, and everything that changes underneath it is
  // read through a ref.
  const timeLeftRef = useRef(READING_SECONDS);
  const answerRef = useRef('');
  answerRef.current = transcript || textInput;
  const evaluateRef = useRef(handleEvaluate);
  evaluateRef.current = handleEvaluate;

  useEffect(() => {
    if (status !== 'asking' && status !== 'buzzed' && status !== 'listening') return;

    timerRef.current = setInterval(() => {
      const next = timeLeftRef.current - 1;
      timeLeftRef.current = next;
      setTimeLeft(next);
      // Fired here rather than inside a setState updater: updaters have to stay
      // pure, and React is free to run them more than once.
      if (next <= 0) {
        // Buzzed in, and not a word heard, from a mic that may simply not have
        // been picking anything up: one more go before it counts as wrong. Not
        // before the buzz — somebody who never buzzed simply did not know it.
        if (status !== 'asking' && !answerRef.current.trim() && !retriedRef.current) {
          retriedRef.current = true;
          timeLeftRef.current = RETRY_SECONDS;
          setTimeLeft(RETRY_SECONDS);
          setNotice("We didn't catch that — say it again, or type it below.");
          return;
        }
        void evaluateRef.current(answerRef.current);
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status]);

  // A mic that is open and hearing nothing looks exactly like a working one.
  useEffect(() => {
    if (status !== 'listening' || transcript) {
      setQuiet(false);
      return;
    }
    const timer = setTimeout(() => setQuiet(true), QUIET_HINT_MS);
    return () => clearTimeout(timer);
  }, [status, transcript]);

  /**
   * Keep the room in the loop.
   *
   * Trivia was the one mini-game that never reported anything, so everyone not
   * answering sat on a waiting screen with no idea what the question even was —
   * and a buzzer nobody can see somebody hit is not worth pressing.
   */
  useEffect(() => {
    if (!triviaState || status === 'loading') return;
    const total = status === 'asking' ? READING_SECONDS : ANSWER_SECONDS;
    roomStore.pushLiveState(room.roomId, activePlayer.id, {
      prompt: triviaState.question,
      detail: status === 'asking' ? 'Reading the question…' : 'Buzzed in — answering',
      progress: 1 - Math.max(0, timeLeft) / total,
      status:
        status === 'correct'
          ? 'CORRECT!'
          : status === 'wrong'
          ? 'Wrong answer'
          : transcript || textInput
          ? `heard: "${transcript || textInput}"`
          : status === 'asking'
          ? 'deciding whether to buzz…'
          : '🚨 BUZZED IN',
      good: status === 'correct' ? true : status === 'wrong' ? false : undefined,
    });
  }, [triviaState, status, timeLeft, transcript, textInput, room.roomId, activePlayer.id]);

  /**
   * Commits to answering.
   *
   * The mic and the text box stay shut until this happens — the whole point of
   * a buzzer is that you say you know it before you find out whether you do.
   */
  const handleBuzz = async () => {
    if (status !== 'asking') return;
    audioSFX.playStreetVendorBell();
    setStatus('buzzed');
    timeLeftRef.current = ANSWER_SECONDS;
    setTimeLeft(ANSWER_SECONDS);
    // Buzzing opens the mic. Connecting takes seconds, so waiting for a second
    // tap on "Speak" spent the short clock before anyone could be heard. The
    // button stays for anyone whose mic needs another go.
    void startListening();
    try {
      await roomStore.buzzTrivia(room.roomId, activePlayer.id);
    } catch {
      // The clock is already running locally; a failed announcement to the room
      // is not worth handing the question back.
    }
  };

  // Listen via Mic
  const startListening = async () => {
    if (sessionRef.current || isEvaluatedRef.current) return;
    setStatus('listening');
    setTranscript('');
    setNotice(null);
    try {
      const accessError = await speechEngine.probeMicPermission();
      if (accessError) {
        // Not stuck on "Listening" with nothing listening: say why, and leave the
        // text box and the button available.
        setStatus('buzzed');
        setNotice(accessError.message);
        return;
      }
      beginListening();
    } catch (err) {
      console.error('Speech recognition error:', err);
      // Back to buzzed, not asking: they have already committed and the short
      // clock is running. Dropping them to 'asking' would offer the buzzer a
      // second time and quietly restore the long one.
      setStatus('buzzed');
    }
  };

  /** The actual session start, unconditional — startListening's guard lives above it. */
  const beginListening = () => {
    sessionRef.current = speechEngine.listen({
      roomId: room.roomId,
      mode: 'dictation',
      language: 'en-US',
      // No target word: the client is not told the answer, so it cannot match
      // against it. The player submits when they finish, or the timer does.
      targetWord: '',
      onResult: (res) => {
        setTranscript(res.transcript);
        // Any new words mean they are still talking; only words that stop
        // changing are an answer.
        if (settleRef.current) {
          clearTimeout(settleRef.current);
          settleRef.current = null;
        }
        const said = res.transcript.trim();
        if (said) {
          settleRef.current = setTimeout(
            () => void evaluateRef.current(said),
            res.isFinal ? SETTLE_AFTER_FINAL_MS : SETTLE_MS
          );
        }
      },
      onError: (err) => {
        console.error('Speech error:', err);
      },
    });
  };

  /** Restarts the listening session with the mic taken off the call. */
  const restartWithMicPriority = () => {
    if (status !== 'listening') return;
    micStream.setSpeechPriority(true);
    sessionRef.current?.stop();
    beginListening();
  };

  const toggleMic = () => {
    const muted = speechEngine.toggleMicMute();
    setIsMicMuted(muted);
  };

  const loading = !triviaState || status === 'loading';
  const beat: Beat = status === 'correct' || status === 'wrong' || status === 'asking' ? status : status === 'evaluating' || loading ? 'checking' : 'answering';

  return (
    <QuizView
      question={loading ? 'Here comes your question…' : triviaState.question}
      asker="A question for you"
      beat={beat}
      share={timeLeft / (status === 'asking' ? READING_SECONDS : ANSWER_SECONDS)}
      seconds={beat === 'asking' || beat === 'answering' ? timeLeft : null}
      said={transcript}
      crowd={room.players.filter((p) => p.id !== activePlayer.id)}
      onBuzz={handleBuzz}
      fill
    >
      {status === 'asking' && (
        <>
          <button className={`${s.go} ${title.className}`} onClick={handleBuzz}>
            I know it!
          </button>
          <p className={s.quiet}>Hit the buzzer, then say your answer within {ANSWER_SECONDS} seconds.</p>
        </>
      )}

      {beat === 'answering' && (
        <>
          <h2 className={title.className}>{transcript ? `“${transcript}”` : status === 'listening' ? 'Say your answer' : 'You’re in. Answer now!'}</h2>
          {notice && <p className={s.warn}>{notice}</p>}
          {quiet && !notice && <p>I can’t hear you yet. Check your mic, or type it below.</p>}
          <MicContentionNotice active={status === 'listening'} onClaimPriority={restartWithMicPriority} />
          {status === 'buzzed' && (
            <button className={`${s.go} ${title.className}`} onClick={startListening}>
              Speak
            </button>
          )}
          <form
            className={s.typed}
            onSubmit={(e) => {
              e.preventDefault();
              if (textInput.trim()) void handleEvaluate(textInput);
            }}
          >
            <button type="button" onClick={toggleMic} aria-label={isMicMuted ? 'Turn my mic on' : 'Mute my mic'} aria-pressed={isMicMuted}>
              {isMicMuted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            {/* The server caps an answer at 120; stopping here means a long one is
                visibly refused rather than quietly cut after submitting. */}
            <input value={textInput} onChange={(e) => setTextInput(e.target.value)} maxLength={120} placeholder="Or type it here" aria-label="Type your answer" autoComplete="off" enterKeyHint="send" />
            <button type="submit" disabled={!textInput.trim()}>
              Send
            </button>
          </form>
        </>
      )}

      {status === 'evaluating' && <h2 className={title.className}>{transcript || textInput ? `“${transcript || textInput}”` : 'Time!'}</h2>}
      {status === 'evaluating' && <p>Let’s see…</p>}

      {status === 'correct' && (
        <>
          <h2 className={title.className}>Correct! +100</h2>
          <p>{triviaState?.funFact}</p>
        </>
      )}
      {status === 'wrong' && (
        <>
          <h2 className={title.className}>Not this time</h2>
          {triviaState?.answer && <p>The answer was {triviaState.answer}.</p>}
          <p className={s.quiet}>{triviaState?.funFact}</p>
        </>
      )}
    </QuizView>
  );
}
