'use client';

// Pitch Bird: the player's voice flies a bird. A higher note flies higher, and
// silence falls. Sing a note, sit at that height.
//
// This part listens, keeps the score and tells the room. The rules are in
// worlds/bird/flight.ts, and worlds/bird/openSky.ts draws it.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Music } from 'lucide-react';
import { Player } from '@/lib/types';
import { usePitchDetection, CALIBRATION_MS } from '@/hooks/usePitchDetection';
import { useAttemptWindow } from '@/hooks/useAttemptWindow';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { publishFrame } from '@/lib/liveFrames';
import { title } from './worlds/fonts';
import s from './worlds/worlds.module.css';
import BirdView, { type BirdPicture } from './worlds/bird/BirdView';
import { FIELD, adviceFor, hover, newFlight, nextGate, playFor, stepFlight, type Advice, type FlightEvent, type GateKind } from './worlds/bird/flight';

type Stage = 'calibrating' | 'playing' | 'crashed';

interface PitchBirdCanvasProps {
  player: Player;
  /** Needed so spectators can be shown what is happening. */
  roomId: string;
  onComplete: (score: number) => void;
}

const WAY: Record<GateKind, string> = { high: 'Over the red pipes', low: 'Under the blue pipes', steady: 'Between the yellow pipes' };
const SAY: Record<Advice, { word: string; ink: string; icon: React.ReactNode }> = {
  free: { word: 'Sing a note', ink: '#ffe9b8', icon: <Music /> },
  hold: { word: 'Hold that note', ink: '#8dffba', icon: <Check strokeWidth={3.5} /> },
  higher: { word: 'Sing higher', ink: '#ff8a7e', icon: <ArrowUp strokeWidth={3.5} /> },
  lower: { word: 'Sing lower', ink: '#6fd6ff', icon: <ArrowDown strokeWidth={3.5} /> },
};

export default function PitchBirdCanvas({ player, roomId, onComplete }: PitchBirdCanvasProps) {
  const { volume, lift, isCalibrated, startCalibration, stopDetection } = usePitchDetection();
  const [stage, setStage] = useState<Stage>('calibrating');
  const [micError, setMicError] = useState(false);
  const [skyUp, setSkyUp] = useState(false);
  const [listening, setListening] = useState(false);
  const [count, setCount] = useState(Math.ceil(CALIBRATION_MS / 1000));
  const [advice, setAdvice] = useState<{ say: Advice; kind: GateKind | null; hot: boolean }>({ say: 'free', kind: null, hot: false });
  const [gates, setGates] = useState(0);

  // Calibration is warm-up. The attempt is the flight, and the room's replay
  // recorder runs only while this is open. See attemptWindow.ts.
  useAttemptWindow(player.id, stage === 'playing');

  const flight = useRef(newFlight());
  const heard = useRef({ lift: 0, volume: 0 });
  heard.current = { lift, volume };
  const stageNow = useRef<Stage>('calibrating');
  stageNow.current = stage;

  const listen = () => {
    setMicError(false);
    void startCalibration().then((ok) => {
      setMicError(!ok);
      setListening(ok);
    });
  };
  const onReady = useCallback(() => setSkyUp(true), []);
  // Building the sky can hold a slow phone up for a second or two. A warm-up
  // during that time would miss half of what was sung and learn the wrong range,
  // so it waits for a picture that moves smoothly, though not for ever.
  useEffect(() => {
    const enough = setTimeout(onReady, 10000);
    return () => clearTimeout(enough);
  }, [onReady]);
  useEffect(() => {
    if (skyUp) listen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skyUp]);

  useEffect(() => {
    if (stage !== 'calibrating' || !listening) return;
    const timer = setInterval(() => setCount((c) => Math.max(1, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [stage, listening]);

  useEffect(() => {
    if (!isCalibrated || stageNow.current !== 'calibrating') return;
    // Off it goes, from wherever the warm-up left it.
    const { y, vy } = flight.current;
    flight.current = { ...newFlight(), y, vy, wasY: y };
    setStage('playing');
  }, [isCalibrated]);

  // Tell the room the flight is over. The loop only reports while flying, so
  // without this the last thing anyone was told is "in the air" -- and the replay
  // recorder on every other device keeps running through the crash screen.
  useEffect(() => {
    if (stage !== 'crashed' || !roomId) return;
    roomStore.pushLiveState(roomId, player.id, {
      prompt: `${Math.floor(flight.current.distance / 10)}m`,
      detail: 'flying on pitch',
      score: flight.current.score,
      status: 'CRASHED',
      good: false,
      attempting: false,
    });
  }, [stage, roomId, player.id]);

  const last = useRef(0);
  const look = useCallback(
    (ms: number): BirdPicture => {
      const f = flight.current, gap = last.current ? ms - last.current : 0, at = stageNow.current;
      last.current = ms;
      let news: BirdPicture['news'] = null;
      if (at === 'calibrating') {
        playFor(f, gap, () => (hover(f, heard.current.lift), []));
      } else if (at === 'playing') {
        const events = playFor<FlightEvent>(f, gap, () => stepFlight(f, heard.current.lift, heard.current.volume));
        for (const event of events) {
          if (event.type === 'scrape') audioSFX.playTireScrape();
          else if (event.type === 'gate') {
            audioSFX.playGatePassed();
            setGates((n) => n + 1);
            news = 'cheer';
          } else {
            audioSFX.playCrashBoom();
            news = 'crash';
            stageNow.current = 'crashed';
            setStage('crashed');
          }
        }
      }
      const y = f.wasY + (f.y - f.wasY) * f.part, back = f.speed * (1 - f.part), next = nextGate(f.gates), say = adviceFor(f.y, next), hot = f.hot > 0;
      if (at === 'playing') {
        setAdvice((was) => (was.say === say && was.kind === (next?.kind ?? null) && was.hot === hot ? was : { say, kind: next?.kind ?? null, hot }));
        // Let the room watch it happen. Everything is a fraction of the field, so
        // it can be drawn again at whatever size their screen happens to be.
        const after = f.gates.find((g) => next && g.id === next.id + 1), metres = Math.floor(f.distance / 10);
        publishFrame(player.id, 'pitch_bird', {
          y: f.y / FIELD.h,
          score: f.score,
          dist: metres,
          hot,
          vol: heard.current.volume,
          sp: f.speed,
          // -1 when there is no gate in sight.
          gx: next ? next.x / FIELD.w : -1,
          gt: next ? next.top / FIELD.h : 0,
          gb: next ? next.floor / FIELD.h : 0,
          hx: after ? after.x / FIELD.w : -1,
          ht: after ? after.top / FIELD.h : 0,
          hb: after ? after.floor / FIELD.h : 0,
        });
        // The slower copy that lasts: what somebody with no connection to this
        // phone sees. It limits itself, see pushLiveState.
        roomStore.pushLiveState(roomId, player.id, {
          prompt: `${metres}m`,
          detail: 'flying on pitch',
          score: f.score,
          status: hot ? 'straining!' : 'in the air',
          good: true,
          attempting: true,
        });
      }
      return {
        y,
        vy: f.vy,
        gates: f.gates.map((g) => ({ ...g, x: g.x + (f.over ? 0 : back) })),
        distance: f.distance - (f.over ? 0 : back),
        voice: Math.min(1, heard.current.volume / 80),
        hot,
        advice: at === 'playing' ? say : 'free',
        down: f.over,
        score: f.score,
        news,
      };
    },
    [player.id, roomId]
  );

  const finish = () => {
    stopDetection();
    onComplete(flight.current.score);
  };

  const { word, ink, icon } = SAY[advice.say];
  return (
    <BirdView
      player={player}
      look={look}
      fill
      onReady={onReady}
      label="Your bird flying over a planet of clouds, towards gates made of organ pipes."
      extra={stage === 'playing' && gates > 0 && <b key={gates} className={`${s.plus} ${title.className}`}>+100</b>}
    >
      {stage === 'calibrating' && (
        <>
          {micError ? (
            <>
              <h2 className={title.className}>We cannot hear you</h2>
              <p>Allow the microphone for this site, then try again.</p>
              <button className={`${s.go} ${title.className}`} onClick={listen}>Try again</button>
            </>
          ) : !listening ? (
            <>
              <h2 className={title.className}>Here comes your bird</h2>
              <p>You fly it with your voice. If your phone asks for the microphone, say yes.</p>
            </>
          ) : (
            <>
              <b className={`${s.count} ${title.className}`}>{count}</b>
              <h2 className={title.className}>Warm up your voice</h2>
              <p>Slide “ahhh” from your deepest voice right up to your highest squeak. The bird follows you.</p>
            </>
          )}
        </>
      )}
      {stage === 'playing' && (
        <>
          <div className={s.advice} data-say={advice.say} style={{ '--ink': ink } as React.CSSProperties}>
            <i>{icon}</i>
            <b className={title.className}>{word}</b>
          </div>
          <p className={advice.hot ? s.warn : undefined}>{advice.hot ? 'Choi, take am easy! No need to shout.' : advice.kind ? WAY[advice.kind] : 'The higher the note, the higher you fly.'}</p>
        </>
      )}
      {stage === 'crashed' && (
        <>
          <h2 className={title.className}>Down you go!</h2>
          <div className={s.result}>
            <div>
              <b className={title.className}>{Math.floor(flight.current.distance / 10)} m</b>
              <span className={s.label}>flown</span>
            </div>
            <div>
              <b className={title.className}>+{flight.current.score}</b>
              <span className={s.label}>points</span>
            </div>
          </div>
          <button className={`${s.go} ${title.className}`} onClick={finish}>Continue</button>
        </>
      )}
    </BirdView>
  );
}
