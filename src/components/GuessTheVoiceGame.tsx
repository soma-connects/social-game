'use client';

import React, { useState, useEffect, useRef } from 'react';
import { RoomState, Player, GuessTheVoiceState } from '@/lib/types';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { roomStore } from '@/lib/roomStore';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { PickPlayer } from './stage/parts';
import g from './stage/games.module.css';
import Face from './ui/Face';
import ui from './ui/ui.module.css';
import { Check, Loader2, Mic, Play, Square, VenetianMask, X } from 'lucide-react';

interface GuessTheVoiceGameProps {
  room: RoomState;
  activePlayer: Player;
  myPlayer: Player;
  isMyTurn: boolean;
  roomId: string;
}

export default function GuessTheVoiceGame({
  room,
  activePlayer,
  myPlayer,
  isMyTurn,
  roomId
}: GuessTheVoiceGameProps) {
  const state = room.guessTheVoiceState as GuessTheVoiceState | undefined | null;
  const serverPhase = state?.phase;
  
  const [localPhase, setLocalPhase] = useState<'prompting' | 'recording' | 'playback' | 'voting' | 'reveal'>(
    serverPhase || 'prompting'
  );
  const [isRecording, setIsRecording] = useState(false);
  const [selectedVotedId, setSelectedVotedId] = useState<string | null>(null);
  /** This round's recording, fetched from server memory — it is never in the room document. */
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  const isPerformer = state?.performerId === myPlayer.id;

  // Fetch the take whenever a new one lands. Keyed on clipAt so a re-record
  // replaces the old audio instead of replaying it.
  const clipAt = state?.clipAt ?? null;
  useEffect(() => {
    setClipUrl(null);
    audioRef.current = null;
    if (!clipAt) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/room/${roomId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'guess_voice_clip', token: roomStore.getMyToken(roomId) ?? '' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && typeof data.clip === 'string') setClipUrl(data.clip);
      } catch {
        /* the play button stays on "processing"; the round can still be voted on */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clipAt, roomId]);

  // Sync server phase to local phase
  useEffect(() => {
    if (serverPhase) {
      setLocalPhase(serverPhase);
    }
  }, [serverPhase]);

  useEffect(() => {
    if (isPerformer && localPhase === 'prompting' && state?.prompt) {
      aiGameMaster.speak("You are the secret voice! Get ready to read the prompt...");
    } else if (!isPerformer && localPhase === 'prompting') {
      aiGameMaster.speak("Someone's voice is disguised, get ready to guess who it is!");
    }
  }, [isPerformer, localPhase, state?.prompt]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = reader.result as string;
          // Send to server
          await roomStore.send(roomId, { 
              action: 'guess_voice_submit', 
              playerId: myPlayer.id,
              audioBlobUrl: base64Audio
            });
        };
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Microphone access denied or failed", err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setLocalPhase('playback');
    }
  };

  const playDisguisedAudio = () => {
    if (clipUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio(clipUrl);
        // Distort the audio using standard HTML5 Audio attributes
        audioRef.current.preservesPitch = false;
        audioRef.current.playbackRate = 0.6; // Deep voice distortion
      }
      audioRef.current.play();
    }
  };

  const submitVote = async (guessedPlayerId: string) => {
    if (selectedVotedId) return;
    setSelectedVotedId(guessedPlayerId);
    
    await roomStore.send(roomId, { 
        action: 'guess_voice_vote', 
        playerId: myPlayer.id,
        vote: guessedPlayerId
      });
  };

  const completeGame = async () => {
    if (!isMyTurn) return;
    // Calculate rewards
    let correctCount = 0;
    Object.values(state?.votes || {}).forEach(vote => {
      if (vote === state?.performerId) correctCount++;
    });
    const reward = correctCount === 0 ? 150 : correctCount * 50;
    roomStore.completeMiniGame(roomId, 'guess_the_voice', reward);
  };

  if (!state) return null;

  const mystery = room.players.find((p) => p.id === state.performerId);
  const setup = localPhase === 'prompting' || localPhase === 'recording';
  const votes = Object.entries(state.votes || {});

  return (
    <Stage game="guess_the_voice">
      <Hud heading="Guess the Voice" sub={isPerformer ? 'You are the mystery voice' : setup ? 'Somebody is recording' : localPhase === 'reveal' ? 'Time to own up' : 'Listen, then guess'} />

      {setup && isPerformer && (
        <>
          <div className={stage.middle}>
            <p className={stage.say}>Read this out loud</p>
            <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
              {state.prompt}
            </h2>
          </div>
          <div className={stage.bottom}>
            {localPhase === 'prompting' ? (
              // The consent moment. Nobody is recorded without first being told
              // exactly who hears it and what happens to it afterwards.
              <>
                <p className={stage.hint}>
                  Your recording is played, disguised, only to the players in this room. It is deleted when the round ends, or after 10 minutes at most.
                </p>
                <button type="button" onClick={() => setLocalPhase('recording')} className={`${ui.go} ${titleFont.className}`}>
                  I agree, ready to record
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onMouseDown={startRecording}
                  onMouseUp={stopRecording}
                  onTouchStart={startRecording}
                  onTouchEnd={stopRecording}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-label={isRecording ? 'Let go to stop' : 'Hold to record'}
                  data-idle={!isRecording}
                  data-breathe={isRecording}
                  className={`${stage.mic} ${g.hold}`}
                >
                  <i />
                  <i />
                  <span>{isRecording ? <Square className="fill-current" /> : <Mic strokeWidth={2.4} />}</span>
                </button>
                <p className={stage.say}>{isRecording ? 'Let go when you are done' : 'Hold it down and speak'}</p>
              </>
            )}
          </div>
        </>
      )}

      {setup && !isPerformer && (
        <div className={stage.middle}>
          <Mystery />
          <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
            The mystery voice is getting ready
          </h2>
        </div>
      )}

      {(localPhase === 'playback' || localPhase === 'voting') && (
        <div className={stage.middle}>
          <button type="button" onClick={playDisguisedAudio} disabled={!clipUrl} data-off={!clipUrl} aria-label="Play the mystery voice" className={stage.mic}>
            <span>{clipUrl ? <Play className="ml-1 fill-current" /> : <Loader2 className="animate-spin" />}</span>
          </button>
          <p className={stage.say}>{clipUrl ? 'Tap to hear it, slowed right down' : 'Disguising the voice'}</p>
          {localPhase === 'voting' &&
            (isPerformer ? (
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
                Say nothing. They are guessing
              </h2>
            ) : (
              <>
                <h2 className={`${stage.ask} ${titleFont.className}`}>Who is it?</h2>
                <PickPlayer players={room.players} chosen={selectedVotedId} shut={!!selectedVotedId} except={myPlayer.id} onPick={submitVote} />
                {selectedVotedId && <p className={stage.say}>Your guess is in.</p>}
              </>
            ))}
        </div>
      )}

      {localPhase === 'reveal' && (
        <>
          <div className={stage.middle}>
            {mystery && <Face avatar={mystery.avatar} size={132} talking />}
            <h2 className={`${stage.ask} ${titleFont.className}`}>It was {mystery?.name}</h2>
            <ul className={g.guesses}>
              {votes.map(([voterId, guessedId]) => {
                const voter = room.players.find((p) => p.id === voterId);
                const correct = guessedId === state.performerId;
                return (
                  <li key={voterId}>
                    {voter && <Face avatar={voter.avatar} size={32} />}
                    <span>
                      {voter?.name} said {room.players.find((p) => p.id === guessedId)?.name}
                    </span>
                    {correct ? <Check color="#2ee59d" strokeWidth={3.4} aria-label="Right" /> : <X color="#ff9d92" strokeWidth={3} aria-label="Wrong" />}
                  </li>
                );
              })}
              {votes.length === 0 && <p className={stage.say}>Nobody guessed.</p>}
            </ul>
          </div>
          <div className={stage.bottom}>
            {isMyTurn ? (
              <button type="button" onClick={completeGame} className={`${ui.go} ${titleFont.className}`}>
                Carry on
              </button>
            ) : (
              <p className={stage.hint}>{activePlayer.name} moves the room on.</p>
            )}
          </div>
        </>
      )}
    </Stage>
  );
}

function Mystery() {
  return (
    <span className={g.secret}>
      <VenetianMask strokeWidth={1.8} />
    </span>
  );
}
