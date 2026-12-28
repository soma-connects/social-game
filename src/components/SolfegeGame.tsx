'use client';

// Karaoke — Solfège rounds.
//
// Call and response: the tonic is played, a syllable is named, and the player
// has a few seconds to find that interval and hold it. Scored on how much of
// the window they spent on pitch rather than whether they hit it instantly,
// because a voice sliding off a held note is the entertaining part.
//
// Uses no speech recognition at all, which is why it works where the Voice
// Arena struggles — there is nothing to transcribe, only a frequency to measure.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Mic, Music, Volume2 } from 'lucide-react';
import { Player } from '@/lib/types';
import { usePitchDetection } from '@/hooks/usePitchDetection';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { useAttemptWindow } from '@/hooks/useAttemptWindow';
import {
  CLOSE_CENTS,
  GRACE_SECONDS,
  HOLD_SECONDS,
  PERFECT_CENTS,
  ROUNDS_PER_TURN,
  SOLFEGE,
  SolfegeDegree,
  centsError,
  classify,
  directionFor,
  pickRound,
  scoreRound,
  targetFrequency,
  verdictFor,
} from '@/lib/solfege';
import Stage, { Hud, MicButton, stage as stageCss, titleFont } from './stage/Stage';
import g from './stage/games.module.css';
import ui from './ui/ui.module.css';

/**
 * Cents shown top-to-bottom on the meter.
 *
 * A minor third either way. The first version spanned half an octave, which
 * made a wildly wrong note and a slightly wrong one look nearly identical.
 */
const METER_RANGE = 300;
const METER_FOLLOW_TOWARD_TARGET = 0.55;
const METER_FOLLOW_AWAY = 0.35;

interface SolfegeGameProps {
  player: Player;
  /** Needed so spectators can be shown what is happening. */
  roomId: string;
  onComplete: (score: number) => void;
}

type Step = 'calibrating' | 'listen' | 'sing' | 'verdict' | 'finished';

export default function SolfegeGame({ player, roomId, onComplete }: SolfegeGameProps) {
  const { pitch, volume, isCalibrated, isActive, getRange, startCalibration, stopDetection } =
    usePitchDetection();

  const [stage, setStage] = useState<Step>('calibrating');
  const [micError, setMicError] = useState(false);
  const [roundIndex, setRoundIndex] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [target, setTarget] = useState<{ tonic: number; degree: SolfegeDegree } | null>(null);
  const [liveCents, setLiveCents] = useState<number | null>(null);
  const [listenPhase, setListenPhase] = useState<'tonic' | 'target'>('tonic');
  const [holdLeft, setHoldLeft] = useState(HOLD_SECONDS);
  const [verdict, setVerdict] = useState<{ text: string; points: number; accuracy: number } | null>(null);

  // Calibration is warm-up and 'finished' is over. Everything between is the
  // attempt, so the room's replay recorder runs across the whole run of rounds
  // instead of restarting each one and keeping only the last. See attemptWindow.ts.
  const attempting = stage !== 'calibrating' && stage !== 'finished';
  useAttemptWindow(player.id, attempting);

  // Sampled while the player holds the note. A ref, because the sampling loop
  // must not re-render on every frame.
  const samplesRef = useRef<number[]>([]);
  const pitchRef = useRef(0);
  // Displayed position is smoothed separately from the scored samples: scoring
  // wants the raw truth, the eye wants something that does not vibrate.
  const smoothCentsRef = useRef<number | null>(null);
  const targetRef = useRef<{ tonic: number; degree: SolfegeDegree } | null>(null);
  const stopToneRef = useRef<() => void>(() => {});
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  pitchRef.current = pitch;
  targetRef.current = target;

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms));
  };

  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const ok = await startCalibration();
      if (!cancelled && !ok) setMicError(true);
    })();
    return () => {
      cancelled = true;
      clearTimers();
      stopToneRef.current();
      stopDetection();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Round driver ──────────────────────────────────────────────────────────
  const beginRound = useCallback(() => {
    const round = pickRound(getRange(), targetRef.current?.degree.name);
    setTarget(round);
    setVerdict(null);
    setLiveCents(null);
    smoothCentsRef.current = null;
    samplesRef.current = [];
    setStage('listen');

    // Play the tonic to set the key, then play the actual note being asked for.
    //
    // The target used to be left unplayed, which turned every round into an
    // ear-training exam: work out where So sits above Do, then produce it. That
    // is a musician's task. Playing the note makes it imitation instead — you
    // copy what you just heard — which is what a party game should ask for.
    stopToneRef.current = audioSFX.playReferenceTone(round.tonic, 1.0);
    setListenPhase('tonic');

    later(() => {
      const hz = targetFrequency(round.tonic, round.degree.semitones);
      stopToneRef.current = audioSFX.playReferenceTone(hz, 1.2);
      setListenPhase('target');
    }, 1200);

    later(() => {
      setStage('sing');
      setHoldLeft(HOLD_SECONDS);
    }, 2700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getRange]);

  // Start the first round once calibration lands.
  useEffect(() => {
    if (isCalibrated && stage === 'calibrating') beginRound();
  }, [isCalibrated, stage, beginRound]);

  // Sampling + countdown while the player is holding the note.
  useEffect(() => {
    if (stage !== 'sing' || !target) return;

    const targetHz = targetFrequency(target.tonic, target.degree.semitones);
    const started = Date.now();

    const sampler = setInterval(() => {
      const cents = centsError(pitchRef.current, targetHz);
      const elapsed = (Date.now() - started) / 1000;

      // The first moment is not scored — everyone slides onto a note rather
      // than landing on it, and grading the search made this feel like a test.
      if (elapsed >= GRACE_SECONDS) samplesRef.current.push(cents);

      // Ease the marker toward the reading instead of snapping to it. The raw
      // signal is fine for scoring but jitters far too fast to read.
      if (Number.isFinite(cents)) {
        const prev = smoothCentsRef.current;
        const follow = prev === null
          ? 1
          : Math.abs(cents) < Math.abs(prev)
            ? METER_FOLLOW_TOWARD_TARGET
            : METER_FOLLOW_AWAY;
        smoothCentsRef.current = prev === null ? cents : prev + (cents - prev) * follow;
        setLiveCents(smoothCentsRef.current);
      } else {
        setLiveCents(null);
      }

      setHoldLeft(Math.max(0, HOLD_SECONDS - elapsed));

      if (elapsed >= HOLD_SECONDS) {
        clearInterval(sampler);
        const result = scoreRound(samplesRef.current);
        setTotalScore((s) => s + result.points);
        setVerdict({
          text: verdictFor(result.quality, result.bestCents),
          points: result.points,
          accuracy: result.accuracy,
        });
        if (result.quality === 'perfect') audioSFX.playChoiSuccess();
        else if (result.quality === 'miss') audioSFX.playWhaalaFailure();
        setStage('verdict');
      }
    }, 60);

    return () => clearInterval(sampler);
  }, [stage, target]);

  const nextRound = () => {
    const next = roundIndex + 1;
    if (next >= ROUNDS_PER_TURN) {
      setStage('finished');
      return;
    }
    setRoundIndex(next);
    beginRound();
  };

  const off = liveCents ?? 0;
  const quality = liveCents === null ? null : classify(liveCents);
  const direction = directionFor(liveCents ?? Number.POSITIVE_INFINITY);

  // Show the room the note being asked for and how it is going, so they can
  // hear the wobble and see the target at the same time.
  useEffect(() => {
    if (!target) return;
    roomStore.pushLiveState(roomId, player.id, {
      prompt: target.degree.name,
      detail: `round ${Math.min(roundIndex + 1, ROUNDS_PER_TURN)} of ${ROUNDS_PER_TURN}`,
      score: totalScore,
      progress: (roundIndex + (stage === 'verdict' ? 1 : 0)) / ROUNDS_PER_TURN,
      status:
        stage === 'listen'
          ? 'listening to the note…'
          : stage === 'sing'
          ? direction === 'hold'
            ? 'ON PITCH!'
            : direction === 'higher'
            ? 'too low…'
            : direction === 'lower'
            ? 'too high…'
            : 'silent'
          : verdict?.text,
      good: stage === 'sing' ? direction === 'hold' : verdict ? verdict.points >= 50 : undefined,
      attempting,
    });
  }, [target, stage, direction, totalScore, roundIndex, verdict, roomId, player.id, attempting]);

  const name = target?.degree.name === 'Do↑' ? 'high Do' : target?.degree.name;
  // Marker position, inverted because higher pitch belongs at the top.
  const markerPct = Math.max(0, Math.min(100, 50 - (off / METER_RANGE) * 50));

  // ── Mic refused ───────────────────────────────────────────────────────────
  if (micError) {
    return (
      <Stage game="solfege">
        <Hud player={player} sub="Karaoke" />
        <div className={stageCss.middle}>
          <h2 className={`${stageCss.ask} ${titleFont.className}`}>We cannot hear you</h2>
          <p className={stageCss.say}>Karaoke needs your mic. Allow it for this site, then load the page again.</p>
        </div>
        <div className={stageCss.bottom}>
          <button type="button" onClick={() => onComplete(0)} className={`${ui.go} ${titleFont.className}`}>
            Skip this turn
          </button>
        </div>
      </Stage>
    );
  }

  const round = Math.min(roundIndex + 1, ROUNDS_PER_TURN);
  const say = { higher: 'Go higher', lower: 'Go lower', hold: 'Hold it', silent: 'Sing out' }[direction];
  const SayIcon = { higher: ArrowUp, lower: ArrowDown, hold: Check, silent: Mic }[direction];

  return (
    <Stage game="solfege">
      <Hud player={player} sub={`Karaoke, note ${round} of ${ROUNDS_PER_TURN}`} talking={stage === 'sing'}>
        <span className={stageCss.clock} aria-label={`${totalScore} points`}>
          {totalScore} <small>pts</small>
        </span>
      </Hud>

      {/* The room sets the notes to this voice before asking for any. */}
      {stage === 'calibrating' && (
        <>
          <div className={stageCss.middle}>
            <h2 className={`${stageCss.ask} ${titleFont.className}`}>Warm up your voice</h2>
            <p className={stageCss.say}>Hum low, then slide up high. You only get notes you can reach.</p>
          </div>
          <div className={stageCss.bottom}>
            <MicButton label="Listening" on={isActive} loud={volume / 100} />
          </div>
        </>
      )}

      {/* The key, then the note to copy */}
      {stage === 'listen' && target && (
        <div className={stageCss.middle}>
          <Volume2 className="h-12 w-12 animate-pulse" />
          <h2 className={`${stageCss.ask} ${titleFont.className}`}>{listenPhase === 'tonic' ? 'This is Do' : `This is ${name}`}</h2>
          <Solfa on={listenPhase === 'tonic' ? 'Do' : target.degree.name} />
          <p className={stageCss.say}>{listenPhase === 'tonic' ? 'It sets the tune.' : 'Listen. You sing it next.'}</p>
        </div>
      )}

      {/* "Go up" or "go down", in words, large. The staff is where that comes from. */}
      {stage === 'sing' && target && (
        <div className={stageCss.middle}>
          <p className={stageCss.say}>Sing {name}</p>
          <p className={`${g.advice} ${titleFont.className}`} data-say={direction} aria-live="polite">
            <SayIcon /> {say}
          </p>
          <div className={g.staff}>
            <div className={g.near} style={band(CLOSE_CENTS)} />
            <div className={g.true} style={band(PERFECT_CENTS)} />
            <b>Too high</b>
            <b>Too low</b>
            {liveCents !== null && (
              <span className={g.note} style={{ top: `${markerPct}%`, '--ink': quality === 'perfect' ? '#2ee59d' : quality === 'close' ? '#ffd166' : '#ff7a6e' } as React.CSSProperties}>
                <Music strokeWidth={2.6} />
              </span>
            )}
          </div>
          <p className={stageCss.say}>{holdLeft.toFixed(1)} seconds</p>
        </div>
      )}

      {stage === 'verdict' && verdict && (
        <>
          <div className={stageCss.middle}>
            <h2 className={`${stageCss.ask} ${titleFont.className}`}>{verdict.text}</h2>
            <div className={stageCss.numbers}>
              <p>
                <b className={titleFont.className}>+{verdict.points}</b>
                <small>points</small>
              </p>
              <p>
                <b className={titleFont.className}>{Math.round(verdict.accuracy * 100)}%</b>
                <small>in tune</small>
              </p>
            </div>
          </div>
          <div className={stageCss.bottom}>
            <div className={stageCss.pips} aria-hidden="true">
              {Array.from({ length: ROUNDS_PER_TURN }, (_, i) => (
                <i key={i} data-on={i <= roundIndex} />
              ))}
            </div>
            <button type="button" onClick={nextRound} className={`${ui.go} ${titleFont.className}`}>
              {roundIndex + 1 >= ROUNDS_PER_TURN ? 'See your total' : 'Next note'}
            </button>
          </div>
        </>
      )}

      {stage === 'finished' && (
        <>
          <div className={stageCss.middle}>
            <h2 className={`${stageCss.ask} ${titleFont.className}`}>{totalScore} points</h2>
            <p className={stageCss.say}>
              {totalScore >= 350 ? 'What an ear! A choir is calling you.' : totalScore >= 180 ? 'Not bad. You can hold a note.' : 'We will never speak of this. Try again next round.'}
            </p>
          </div>
          <div className={stageCss.bottom}>
            <button
              type="button"
              onClick={() => {
                stopDetection();
                onComplete(totalScore);
              }}
              className={`${ui.go} ${titleFont.className}`}
            >
              Carry on
            </button>
          </div>
        </>
      )}
    </Stage>
  );
}

/** How much of the staff counts as close enough. */
const band = (cents: number) => ({ top: `${50 - (cents / METER_RANGE) * 50}%`, height: `${(cents / METER_RANGE) * 100}%` });

/** Do to Do as stairs, with the one being played lit up. */
function Solfa({ on }: { on: string }) {
  return (
    <div className={g.solfa} aria-hidden="true">
      {SOLFEGE.map((d, i) => (
        <i key={d.name} data-on={d.name === on} style={{ '--n': i } as React.CSSProperties}>
          {d.name.replace('↑', '')}
        </i>
      ))}
    </div>
  );
}
