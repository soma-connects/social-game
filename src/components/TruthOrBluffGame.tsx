'use client';

import React, { useState, useEffect } from 'react';
import { RoomState, Player, TruthBluffState } from '@/lib/types';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { speechEngine } from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import { Mic, Square } from 'lucide-react';
import { micStream } from '@/lib/micStream';
import MicContentionNotice from './MicContentionNotice';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { People, Waiting } from './stage/parts';
import g from './stage/games.module.css';
import ui from './ui/ui.module.css';

const NTH = ['First', 'Second', 'Third'];

interface TruthOrBluffGameProps {
  room: RoomState;
  activePlayer: Player;
  myPlayer: Player;
  isMyTurn: boolean;
  roomId: string;
}

export default function TruthOrBluffGame({
  room,
  activePlayer,
  myPlayer,
  isMyTurn,
  roomId
}: TruthOrBluffGameProps) {
  const truthBluffState = room.truthBluffState as TruthBluffState | undefined | null;
  const serverPhase = truthBluffState?.phase;
  
  // Local state
  const [localPhase, setLocalPhase] = useState<'prompting' | 'speaking' | 'voting' | 'reveal'>(
    serverPhase || 'prompting'
  );
  const [promptText, setPromptText] = useState('');
  
  // Phase 2 state
  const [claim1, setClaim1] = useState('');
  const [claim2, setClaim2] = useState('');
  const [isRecording1, setIsRecording1] = useState(false);
  const [isRecording2, setIsRecording2] = useState(false);
  const [hasRecorded1, setHasRecorded1] = useState(false);
  const [hasRecorded2, setHasRecorded2] = useState(false);
  /** Which claim is currently being recorded, so a mic-priority claim can restart it. */
  const activeClaimRef = React.useRef<1 | 2 | null>(null);
  const [selectedLieIndex, setSelectedLieIndex] = useState<0 | 1 | null>(null);
  
  // Phase 3 state
  const [timeLeft, setTimeLeft] = useState(15);
  
  // Sync server phase to local phase
  useEffect(() => {
    if (serverPhase) {
      setLocalPhase(serverPhase as any);
    }
  }, [serverPhase]);

  // Initial setup for Phase 1
  useEffect(() => {
    if (isMyTurn && localPhase === 'prompting' && !promptText) {
      const prompt = aiGameMaster.getRandomChallenge('truth_bluff');
      setPromptText(prompt.text);
      aiGameMaster.speak("Truth or Bluff! Tell us two things, one true and one false!");
    }
  }, [isMyTurn, localPhase, promptText]);

  // Countdown timer for Phase 3 (Voting)
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (localPhase === 'voting') {
      timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            if (isMyTurn) {
              handleReveal();
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [localPhase, isMyTurn]);

  const handleReveal = async () => {
    try {
      await roomStore.send(roomId, { action: 'truth_bluff_reveal', playerId: myPlayer.id });
    } catch (e) {
      console.error(e);
    }
  };

  const handleStartSpeaking = () => {
    setLocalPhase('speaking');
  };

  const recordSpeech = async (claimNum: 1 | 2) => {
    const isRec = claimNum === 1 ? isRecording1 : isRecording2;
    if (isRec) {
      speechEngine.stopListening();
      if (claimNum === 1) {
        setIsRecording1(false);
        setHasRecorded1(true);
      } else {
        setIsRecording2(false);
        setHasRecorded2(true);
      }
      return;
    }
    await beginRecording(claimNum);
  };

  /** The actual session start, unconditional — recordSpeech's toggle guard lives above it. */
  const beginRecording = async (claimNum: 1 | 2) => {
    if (claimNum === 1) {
      setIsRecording1(true);
      setHasRecorded1(true);
      if (isRecording2) {
        speechEngine.stopListening();
        setIsRecording2(false);
      }
    } else {
      setIsRecording2(true);
      setHasRecorded2(true);
      if (isRecording1) {
        speechEngine.stopListening();
        setIsRecording1(false);
      }
    }
    activeClaimRef.current = claimNum;

    try {
      const accessError = await speechEngine.probeMicPermission();
      if (accessError) {
        if (claimNum === 1) setIsRecording1(false);
        else setIsRecording2(false);
        return;
      }

      let session: any = null;
      session = speechEngine.listen({
        roomId: roomId,
        mode: 'dictation',
        targetWord: '',
        language: 'en-US',
        onResult: (result: any) => {
          if (result && result.transcript) {
            if (claimNum === 1) setClaim1(result.transcript);
            else setClaim2(result.transcript);
          }
          if (result.isFinal && session) {
            session.stop();
            if (claimNum === 1) setIsRecording1(false);
            else setIsRecording2(false);
          }
        },
        onError: (err) => {
          console.error('Speech recognition error', err);
          if (claimNum === 1) setIsRecording1(false);
          else setIsRecording2(false);
        }
      });

      // Stop automatically after 20s if still open
      setTimeout(() => {
        speechEngine.stopListening();
        if (claimNum === 1) setIsRecording1(false);
        else setIsRecording2(false);
      }, 20000);

    } catch (error) {
      console.error('Speech recognition error', error);
      if (claimNum === 1) setIsRecording1(false);
      else setIsRecording2(false);
    }
  };

  /** Restarts the active claim's recording with the mic taken off the call. */
  const restartWithMicPriority = () => {
    micStream.setSpeechPriority(true);
    const claimNum = activeClaimRef.current;
    if (!claimNum) return;
    speechEngine.stopListening();
    void beginRecording(claimNum);
  };

  const handleSubmitClaims = async () => {
    if (selectedLieIndex === null) return;
    const finalClaim1 = claim1.trim() || 'Statement 1 (Spoken live)';
    const finalClaim2 = claim2.trim() || 'Statement 2 (Spoken live)';
    try {
      await roomStore.send(roomId, {
          action: 'truth_bluff_submit_claims',
          playerId: myPlayer.id,
          claims: [finalClaim1, finalClaim2],
          lieIndex: selectedLieIndex,
          // Sent because the round reads it back out of room state to show the
          // whole room. It never was, so every round displayed the literal
          // words "Truth or Bluff" instead of the prompt just drawn.
          prompt: promptText,
        });
    } catch (e) {
      console.error(e);
    }
  };

  const handleVote = async (index: number) => {
    try {
      await roomStore.send(roomId, {
          action: 'truth_bluff_vote',
          playerId: myPlayer.id,
          voteIndex: index
        });
    } catch (e) {
      console.error(e);
    }
  };

  const votes = truthBluffState?.votes || {};
  const claims = truthBluffState?.claims || [claim1, claim2];
  const others = room.players.filter((p) => p.id !== activePlayer.id);

  // Only the performer ends the round. Everyone else waits for the phase to
  // change — the server now rejects a turn completion from anyone but the
  // active player, so a spectator pressing this would just raise an error.
  const handleContinue = (foundOut: boolean) => {
    if (!isMyTurn) return;
    roomStore.completeMiniGame(roomId, 'truth_or_bluff', foundOut ? 100 : 180);
  };

  const hud = (sub: string, time?: number) => <Hud player={activePlayer} sub={sub} talking={localPhase === 'speaking'} time={time} />;

  if (localPhase === 'prompting') {
    return (
      <Stage game="truth_or_bluff">
        {hud('Truth or Bluff')}
        <div className={stage.middle}>
          {isMyTurn ? (
            <>
              <p className={stage.say}>Say one true thing and one lie about this</p>
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
                {promptText || 'Finding you a question'}
              </h2>
            </>
          ) : (
            <Waiting player={activePlayer} talking={false}>
              {activePlayer.name} is thinking of a lie
            </Waiting>
          )}
          {!isMyTurn && truthBluffState?.prompt && <p className={stage.say}>{truthBluffState.prompt}</p>}
        </div>
        {isMyTurn && (
          <div className={stage.bottom}>
            <button type="button" onClick={handleStartSpeaking} className={`${ui.go} ${titleFont.className}`}>
              I have two
            </button>
          </div>
        )}
      </Stage>
    );
  }

  if (localPhase === 'speaking') {
    if (!isMyTurn) {
      return (
        <Stage game="truth_or_bluff">
          {hud('Truth or Bluff')}
          <div className={stage.middle}>
            <Waiting player={activePlayer}>Listen closely. One of these is a lie</Waiting>
          </div>
        </Stage>
      );
    }
    const mine = [
      { n: 1 as const, text: claim1, on: isRecording1, done: hasRecorded1 },
      { n: 2 as const, text: claim2, on: isRecording2, done: hasRecorded2 },
    ];
    return (
      <Stage game="truth_or_bluff">
        {hud('One truth, one lie')}
        <div className={stage.middle}>
          <div className={g.claims}>
            {mine.map(({ n, text, on, done }) => (
              <div key={n} className={g.claim}>
                <small>{n === 1 ? 'First' : 'Second'}</small>
                <p data-empty={!text} aria-live="polite">
                  {text || (on ? 'Listening' : done ? 'Said out loud' : 'Tap the mic and say it')}
                </p>
                <div className={g.tools}>
                  <button type="button" onClick={() => recordSpeech(n)} data-tone={on ? 'stop' : done ? undefined : 'mic'}>
                    {on ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
                    {on ? 'Stop' : done ? 'Say it again' : 'Speak'}
                  </button>
                  <button type="button" onClick={() => setSelectedLieIndex((n - 1) as 0 | 1)} aria-pressed={selectedLieIndex === n - 1}>
                    This is the lie
                  </button>
                </div>
              </div>
            ))}
          </div>
          <MicContentionNotice active={isRecording1 || isRecording2} onClaimPriority={restartWithMicPriority} />
        </div>
        <div className={stage.bottom}>
          <button
            type="button"
            onClick={handleSubmitClaims}
            disabled={selectedLieIndex === null || (!hasRecorded1 && !claim1) || (!hasRecorded2 && !claim2)}
            className={`${ui.go} ${titleFont.className}`}
          >
            Let them guess
          </button>
          <p className={stage.hint}>{selectedLieIndex === null ? 'Mark which one is the lie. Nobody else sees it.' : 'Only you know which one is the lie.'}</p>
        </div>
      </Stage>
    );
  }

  if (localPhase === 'voting') {
    const hasVoted = myPlayer.id in votes;
    return (
      <Stage game="truth_or_bluff">
        {hud(`${Object.keys(votes).length} of ${others.length} voted`, timeLeft)}
        <div className={stage.middle}>
          <h2 className={`${stage.ask} ${titleFont.className}`}>{isMyTurn ? 'Keep a straight face' : 'Which one is the lie?'}</h2>
          <div className={`${g.claims} mt-2`}>
            {claims.map((claim, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => !isMyTurn && !hasVoted && handleVote(idx)}
                disabled={isMyTurn || hasVoted}
                aria-pressed={hasVoted && votes[myPlayer.id] === idx}
                data-dim={hasVoted && votes[myPlayer.id] !== idx}
                className={g.claim}
              >
                <small>{NTH[idx]}</small>
                <p>{claim}</p>
              </button>
            ))}
          </div>
          <p className={stage.say} aria-live="polite">
            {isMyTurn ? 'They are making up their minds.' : hasVoted ? 'Your vote is in.' : 'Tap the one you do not believe.'}
          </p>
        </div>
      </Stage>
    );
  }

  const lieIndex = truthBluffState?.lieIndex ?? selectedLieIndex;
  const right = others.filter((p) => votes[p.id] === lieIndex);
  const fooled = others.filter((p) => p.id in votes && votes[p.id] !== lieIndex);
  return (
    <Stage game="truth_or_bluff">
      {hud('Truth or Bluff')}
      <div className={stage.middle}>
        <h2 className={`${stage.ask} ${titleFont.className}`}>{right.length === 0 ? `${activePlayer.name} fooled everyone` : `${activePlayer.name} got caught`}</h2>
        <div className={`${g.claims} mt-4`}>
          {claims.map((claim, idx) => {
            const isLie = idx === lieIndex;
            return (
              <div key={idx} className={g.claim}>
                <span className={`${g.stamp} ${titleFont.className}`} style={{ '--ink': isLie ? '#ff6b7f' : '#2ee59d' } as React.CSSProperties}>
                  {isLie ? 'Lie' : 'True'}
                </span>
                <small>{NTH[idx]}</small>
                <p>{claim}</p>
              </div>
            );
          })}
        </div>
        <div className={`${g.sorted} mt-2`}>
          <div>
            <b>Saw through it</b>
            {right.length ? <People players={right} /> : <small>Nobody</small>}
          </div>
          <div>
            <b>Fell for it</b>
            {fooled.length ? <People players={fooled} /> : <small>Nobody</small>}
          </div>
        </div>
      </div>
      <div className={stage.bottom}>
        {isMyTurn ? (
          <button type="button" onClick={() => handleContinue(right.length > 0)} className={`${ui.go} ${titleFont.className}`}>
            Carry on
          </button>
        ) : (
          <p className={stage.hint}>{activePlayer.name} moves the room on.</p>
        )}
      </div>
    </Stage>
  );
}
