'use client';

import React, { useState, useEffect } from 'react';
import { RoomState, Player, DebateState } from '@/lib/types';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { speechEngine } from '@/lib/speechService';
import { roomStore } from '@/lib/roomStore';
import { micStream } from '@/lib/micStream';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { SayIt, Waiting } from './stage/parts';
import g from './stage/games.module.css';
import Face from './ui/Face';
import ui from './ui/ui.module.css';

/** The blue corner and the red corner. */
const INKS = { 1: '#7db4ff', 2: '#ff8a96' };

interface DebateGameProps {
  room: RoomState;
  activePlayer: Player;
  myPlayer: Player;
  isMyTurn: boolean;
  roomId: string;
}

export default function DebateGame({
  room,
  activePlayer,
  myPlayer,
  isMyTurn,
  roomId
}: DebateGameProps) {
  const debateState = room.debateState as DebateState | undefined | null;
  const serverPhase = debateState?.phase;
  
  const [localPhase, setLocalPhase] = useState<'intro' | 'p1_speaking' | 'p2_speaking' | 'voting' | 'reveal'>(
    serverPhase || 'intro'
  );
  
  const [topic, setTopic] = useState(debateState?.topic || '');
  const [side1, setSide1] = useState(debateState?.side1 || '');
  const [side2, setSide2] = useState(debateState?.side2 || '');
  
  const [argument, setArgument] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  /** The keyboard stays hidden until somebody asks for it. */
  const [showTyping, setShowTyping] = useState(false);
  const [timeLeft, setTimeLeft] = useState(15);
  
  useEffect(() => {
    if (serverPhase) setLocalPhase(serverPhase);
  }, [serverPhase]);

  useEffect(() => {
    if (isMyTurn && localPhase === 'intro' && !topic) {
      const prompt = aiGameMaster.getRandomChallenge('debate');
      setTopic(prompt.text);
      // Determine players for side1 and side2. 
      // Typically the backend sets this, but for now we'll just show the generated challenge if it has sides
      setSide1('Pro');
      setSide2('Against');
    }
  }, [isMyTurn, localPhase, topic]);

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
      await roomStore.send(roomId, { action: 'debate_reveal', playerId: myPlayer.id });
    } catch (e) {}
  };

  const handleStartGame = async () => {
    try {
      await roomStore.send(roomId, { action: 'debate_start', playerId: myPlayer.id, topic, side1, side2 });
    } catch (e) {}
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
            setArgument(result.transcript);
          }
          if (result.isFinal && session) {
            session.stop();
            setIsRecording(false);
          }
        },
        onError: () => setIsRecording(false)
      });
      setTimeout(() => {
        speechEngine.stopListening();
        setIsRecording(false);
      }, 15000);
    } catch (error) {
      setIsRecording(false);
    }
  };

  /** Restarts recording with the mic taken off the call. */
  const restartWithMicPriority = () => {
    micStream.setSpeechPriority(true);
    speechEngine.stopListening();
    void beginRecording();
  };

  const handleSubmitArgument = async () => {
    if (!argument) return;
    try {
      await roomStore.send(roomId, {
          action: 'debate_submit_argument',
          playerId: myPlayer.id,
          argument
        });
      setArgument('');
    } catch (e) {}
  };

  const handleVote = async (votePlayerId: 1 | 2) => {
    try {
      await roomStore.send(roomId, {
          action: 'debate_vote',
          playerId: myPlayer.id,
          vote: votePlayerId
        });
    } catch (e) {}
  };

  const players = room.players || [];
  const player1 = players.find(p => p.id === debateState?.player1Id);
  const player2 = players.find(p => p.id === debateState?.player2Id);

  const amIPlayer1 = myPlayer.id === debateState?.player1Id;
  const amIPlayer2 = myPlayer.id === debateState?.player2Id;
  const isMyDebateTurn = (localPhase === 'p1_speaking' && amIPlayer1) || (localPhase === 'p2_speaking' && amIPlayer2);

  const votes = debateState?.votes || {};
  const corners = [
    { n: 1 as const, who: player1, side: debateState?.side1 },
    { n: 2 as const, who: player2, side: debateState?.side2 },
  ];
  const headline = (
    <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
      {debateState?.topic || topic}
    </h2>
  );

  if (localPhase === 'intro') {
    return (
      <Stage game="debate">
        <Hud player={activePlayer} sub="Debate" />
        <div className={stage.middle}>
          {isMyTurn ? (
            <>
              <p className={stage.say}>Two of you argue about</p>
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
                {topic || 'Finding something to fight about'}
              </h2>
            </>
          ) : (
            <Waiting player={activePlayer} talking={false}>
              {activePlayer.name} is picking a fight
            </Waiting>
          )}
        </div>
        {isMyTurn && (
          <div className={stage.bottom}>
            <button type="button" onClick={handleStartGame} className={`${ui.go} ${titleFont.className}`}>
              Start the debate
            </button>
          </div>
        )}
      </Stage>
    );
  }

  if (localPhase === 'p1_speaking' || localPhase === 'p2_speaking') {
    const now = localPhase === 'p1_speaking' ? 1 : 2;
    const speaker = now === 1 ? player1 : player2;
    return (
      <Stage game="debate">
        <Hud heading="Debate" sub={isMyDebateTurn ? 'Your turn to argue' : `${speaker?.name ?? 'Somebody'} has the mic`} />
        <div className={stage.middle}>
          {headline}
          <div className={g.duel}>
            {corners.map(({ n, who, side }) => (
              <div key={n} className={g.corner} data-quiet={n !== now}>
                {who && <Face avatar={who.avatar} size={104} talking={n === now} ink={INKS[n]} />}
                <b className={titleFont.className}>{who?.name}</b>
                <small>{side}</small>
              </div>
            ))}
          </div>
        </div>
        {isMyDebateTurn && (
          <div className={stage.bottom}>
            <SayIt
              value={argument}
              onChange={setArgument}
              recording={isRecording}
              onMic={recordSpeech}
              typing={showTyping}
              onType={() => setShowTyping(true)}
              max={400}
              ask="Tap the mic and make your case"
              send="That's my case"
              onSend={handleSubmitArgument}
              onClaimMic={restartWithMicPriority}
            />
          </div>
        )}
      </Stage>
    );
  }

  if (localPhase === 'voting') {
    const hasVoted = myPlayer.id in votes;
    const canVote = !amIPlayer1 && !amIPlayer2; // Debaters don't vote
    return (
      <Stage game="debate">
        <Hud heading="Debate" sub="The room decides" time={timeLeft} />
        <div className={stage.middle}>
          <p className={stage.say}>{debateState?.topic}</p>
          <h2 className={`${stage.ask} ${titleFont.className}`}>{canVote ? 'Who won it?' : 'They are judging you'}</h2>
          <div className={g.duel}>
            {corners.map(({ n, who, side }) => (
              <button
                key={n}
                type="button"
                onClick={() => canVote && !hasVoted && handleVote(n)}
                disabled={!canVote || hasVoted}
                aria-pressed={hasVoted && votes[myPlayer.id] === n}
                className={g.corner}
              >
                {who && <Face avatar={who.avatar} size={96} ink={INKS[n]} />}
                <b className={titleFont.className}>{who?.name}</b>
                <small>{side}</small>
              </button>
            ))}
          </div>
          {hasVoted && <p className={stage.say}>Your vote is in.</p>}
        </div>
      </Stage>
    );
  }

  const count = (n: 1 | 2) => Object.values(votes).filter((v) => v === n).length;
  const [votes1, votes2] = [count(1), count(2)];
  const winner = votes1 > votes2 ? 1 : votes2 > votes1 ? 2 : null;

  const handleContinue = async () => {
    if (isMyTurn) {
      if (room.roomType === 'board_game') {
        // The setback for losing a sudden-death trap is applied server-side at
        // debate_reveal, from the stored votes. This only closes the phase out.
        try {
          await roomStore.send(roomId, { action: 'complete_trap', coinsLost: 0 });
        } catch (e) {}
      } else if (room.roomType === 'team_battle') {
        try {
          await roomStore.send(roomId, { action: 'complete_team_battle' });
        } catch (e) {}
      } else {
        roomStore.completeMiniGame(roomId, 'debate', 100);
      }
    }
  };

  return (
    <Stage game="debate">
      <Hud heading="Debate" sub={debateState?.topic} />
      <div className={stage.middle}>
        <h2 className={`${stage.ask} ${titleFont.className}`}>{winner === null ? 'The room is split' : `${(winner === 1 ? player1 : player2)?.name ?? `Player ${winner}`} wins it`}</h2>
        <div className={g.duel}>
          {corners.map(({ n, who }) => (
            <div key={n} className={g.corner} data-quiet={winner !== null && winner !== n}>
              {who && <Face avatar={who.avatar} size={104} ink={INKS[n]} talking={winner === n} />}
              <b className={titleFont.className}>{who?.name}</b>
              <span className={`${g.tally} ${titleFont.className}`}>{n === 1 ? votes1 : votes2}</span>
              <small>{(n === 1 ? votes1 : votes2) === 1 ? 'vote' : 'votes'}</small>
            </div>
          ))}
        </div>
      </div>
      <div className={stage.bottom}>
        {isMyTurn ? (
          <button type="button" onClick={handleContinue} className={`${ui.go} ${titleFont.className}`}>
            Carry on
          </button>
        ) : (
          <p className={stage.hint}>{activePlayer.name} moves the room on.</p>
        )}
      </div>
    </Stage>
  );
}
