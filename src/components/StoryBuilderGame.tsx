'use client';

import React, { useState, useEffect } from 'react';
import { RoomState, Player, StoryBuilderState } from '@/lib/types';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { speechEngine } from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import { micStream } from '@/lib/micStream';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { PickPlayer, SayIt, Waiting } from './stage/parts';
import g from './stage/games.module.css';
import Face from './ui/Face';
import ui from './ui/ui.module.css';

interface StoryBuilderGameProps {
  room: RoomState;
  activePlayer: Player;
  myPlayer: Player;
  isMyTurn: boolean;
  roomId: string;
}

export default function StoryBuilderGame({
  room,
  activePlayer,
  myPlayer,
  isMyTurn,
  roomId
}: StoryBuilderGameProps) {
  const storyBuilderState = room.storyBuilderState as StoryBuilderState | undefined | null;
  const serverPhase = storyBuilderState?.phase;
  
  const [localPhase, setLocalPhase] = useState<'prompting' | 'speaking' | 'voting' | 'reveal'>(
    serverPhase || 'prompting'
  );
  
  const [promptText, setPromptText] = useState(storyBuilderState?.prompt || '');
  const [sentence, setSentence] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  /** The keyboard stays hidden until somebody asks for it. */
  const [showTyping, setShowTyping] = useState(false);
  const [timeLeft, setTimeLeft] = useState(15);
  
  useEffect(() => {
    if (serverPhase) {
      setLocalPhase(serverPhase);
    }
  }, [serverPhase]);

  useEffect(() => {
    if (isMyTurn && localPhase === 'prompting' && !promptText) {
      // The active player generates the prompt
      const prompt = aiGameMaster.getRandomChallenge('story_builder');
      setPromptText(prompt.text);
      // Wait for user to trigger start, or just start it automatically on server
    }
  }, [isMyTurn, localPhase, promptText]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (localPhase === 'voting') {
      timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            if (isMyTurn) handleReveal();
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
      await roomStore.send(roomId, { action: 'story_builder_reveal', playerId: myPlayer.id });
    } catch (e) {
      console.error(e);
    }
  };

  const handleStartGame = async () => {
    try {
      await roomStore.send(roomId, { action: 'story_builder_start', playerId: myPlayer.id, prompt: promptText });
    } catch (e) {
      console.error(e);
    }
  };

  const recordSpeech = async () => {
    if (isRecording) {
      speechEngine.stopListening();
      setIsRecording(false);
      return;
    }
    await beginRecording();
  };

  /** The actual session start, unconditional — recordSpeech's toggle guard lives above it. */
  const beginRecording = async () => {
    setIsRecording(true);
    try {
      const accessError = await speechEngine.probeMicPermission();
      if (accessError) {
        setIsRecording(false);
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
            setSentence(result.transcript);
          }
          if (result.isFinal && session) {
            session.stop();
            setIsRecording(false);
          }
        },
        onError: (err) => {
          console.error(err);
          setIsRecording(false);
        }
      });
      setTimeout(() => {
        speechEngine.stopListening();
        setIsRecording(false);
      }, 15000);
    } catch (error) {
      console.error(error);
      setIsRecording(false);
    }
  };

  /** Restarts recording with the mic taken off the call. */
  const restartWithMicPriority = () => {
    micStream.setSpeechPriority(true);
    speechEngine.stopListening();
    void beginRecording();
  };

  const handleSubmitSentence = async () => {
    if (!sentence) return;
    try {
      await roomStore.send(roomId, {
          action: 'story_builder_submit_sentence',
          playerId: myPlayer.id,
          sentence
        });
      setSentence('');
    } catch (e) {
      console.error(e);
    }
  };

  const handleVote = async (votePlayerId: string) => {
    try {
      await roomStore.send(roomId, {
          action: 'story_builder_vote',
          playerId: myPlayer.id,
          votePlayerId
        });
    } catch (e) {
      console.error(e);
    }
  };

  const players = room.players || [];
  const currentPlayer = storyBuilderState ? players[storyBuilderState.currentPlayerIndex] : null;
  const isMySpeakingTurn = currentPlayer?.id === myPlayer.id;

  const votes = storyBuilderState?.votes || {};
  const page = (
    <article className={g.book}>
      <h3 className={titleFont.className}>{storyBuilderState?.prompt || promptText}</h3>
      <div>
        {(storyBuilderState?.story ?? []).map((entry, idx) => {
          const by = players.find((p) => p.id === entry.playerId);
          return (
            <React.Fragment key={idx}>
              <sup>{by?.name ?? 'Somebody'}</sup>
              <span style={{ '--ink': `${by?.avatar.color ?? '#ffd166'}99` } as React.CSSProperties}>{entry.sentence}</span>{' '}
            </React.Fragment>
          );
        })}
        {!storyBuilderState?.story?.length && <em>Nobody has added a line yet.</em>}
      </div>
    </article>
  );

  if (localPhase === 'prompting') {
    return (
      <Stage game="story_builder">
        <Hud player={activePlayer} sub="Story Builder" />
        <div className={stage.middle}>
          {isMyTurn ? (
            <>
              <p className={stage.say}>Your story starts like this</p>
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
                {promptText || 'Opening the book'}
              </h2>
            </>
          ) : (
            <Waiting player={activePlayer} talking={false}>
              {activePlayer.name} is opening the book
            </Waiting>
          )}
        </div>
        {isMyTurn && (
          <div className={stage.bottom}>
            <button type="button" onClick={handleStartGame} className={`${ui.go} ${titleFont.className}`}>
              Start the story
            </button>
            <p className={stage.hint}>Everybody adds one line, in turn.</p>
          </div>
        )}
      </Stage>
    );
  }

  if (localPhase === 'speaking') {
    return (
      <Stage game="story_builder">
        <Hud player={currentPlayer ?? undefined} heading={isMySpeakingTurn ? 'Your line' : undefined} sub={isMySpeakingTurn ? 'What happens next?' : 'is telling the next bit'} talking={isRecording || !isMySpeakingTurn} />
        <div className={stage.middle}>{page}</div>
        {isMySpeakingTurn && (
          <div className={stage.bottom}>
            <SayIt
              value={sentence}
              onChange={setSentence}
              recording={isRecording}
              onMic={recordSpeech}
              typing={showTyping}
              onType={() => setShowTyping(true)}
              max={240}
              ask="Tap the mic and say your line"
              send="Add my line"
              onSend={handleSubmitSentence}
              onClaimMic={restartWithMicPriority}
            />
          </div>
        )}
      </Stage>
    );
  }

  if (localPhase === 'voting') {
    const mine = votes[myPlayer.id];
    return (
      <Stage game="story_builder">
        <Hud heading="The end" sub={`${Object.keys(votes).length} of ${players.length} voted`} time={timeLeft} />
        <div className={stage.middle}>
          <h2 className={`${stage.ask} ${titleFont.className}`}>Who was the funniest?</h2>
          <PickPlayer players={players.filter((p) => p.id !== myPlayer.id)} chosen={mine} shut={mine !== undefined} onPick={handleVote} />
          {mine !== undefined && <p className={stage.say}>Your vote is in.</p>}
          {page}
        </div>
      </Stage>
    );
  }

  const counts: Record<string, number> = {};
  Object.values(votes).forEach((id) => {
    counts[id] = (counts[id] || 0) + 1;
  });
  const [winnerId] = Object.entries(counts).reduce(([best, most], [id, n]) => (n > most ? [id, n] : [best, most]) as [string, number], ['', 0]);
  const winner = players.find((p) => p.id === winnerId);

  return (
    <Stage game="story_builder">
      <Hud heading="The end" sub="Story Builder" />
      <div className={stage.middle}>
        {winner && <Face avatar={winner.avatar} size={124} talking />}
        <h2 className={`${stage.ask} ${titleFont.className}`}>{winner ? `${winner.name} was the funniest` : 'Nobody voted'}</h2>
        {page}
      </div>
      <div className={stage.bottom}>
        {isMyTurn ? (
          <button type="button" onClick={() => roomStore.completeMiniGame(roomId, 'story_builder', 100)} className={`${ui.go} ${titleFont.className}`}>
            Carry on
          </button>
        ) : (
          <p className={stage.hint}>{activePlayer.name} moves the room on.</p>
        )}
      </div>
    </Stage>
  );
}
