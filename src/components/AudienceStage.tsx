'use client';

import React, { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Hourglass, Trophy } from 'lucide-react';
import type { GamePhase, Player, RoomState } from '@/lib/types';
import AiMasterGame from './AiMasterGame';
import AvatarIllustration from './AvatarIllustration';
import AwardsCeremony from './AwardsCeremony';
import BattleScoreboard from './BattleScoreboard';
import DebateGame from './DebateGame';
import GuessTheVoiceGame from './GuessTheVoiceGame';
import MapRenderer from './MapRenderer';
import RoadmapBoard, { type RoadmapBoardProps } from './RoadmapBoard';
import RoastIntermission from './RoastIntermission';
import SpectatorView from './SpectatorView';
import StoryBuilderGame from './StoryBuilderGame';
import TeamBattleIntro from './TeamBattleIntro';
import TeamBattleRecap from './TeamBattleRecap';
import TruthOrBluffGame from './TruthOrBluffGame';
import TruthOrDareGame from './TruthOrDareGame';
import BirdWatch from './worlds/bird/BirdWatch';
import QuizWatch from './worlds/quiz/QuizWatch';
import { dareBody } from '@/lib/gameContent';
import { getTeam } from '@/lib/gameRules';

const loading = () => <p className="p-10 text-center text-sm font-bold text-cyan-300 animate-pulse">Setting up the game...</p>;
const ChessGame = dynamic(() => import('./chess/ChessGame'), { loading });
const LudoGame = dynamic(() => import('./ludo/LudoGame'), { loading });
const WhotGame = dynamic(() => import('./whot/WhotGame'), { loading });
const WordsGame = dynamic(() => import('./words/WordsGame'), { loading });

/** Games one player performs while the rest watch, and what to say they are doing. */
const PERFORMING: Partial<Record<GamePhase, string>> = {
  qualifying_voice: 'is in the Voice Arena',
  solfege: 'is on the karaoke mic',
  spelling_bee: 'is spelling in the Spelling Bee',
  asteroid_defense: 'is defending the station from asteroids',
};

const noop = () => {};

/**
 * The game as the audience sees it: the players' own screens, for somebody who
 * is not in the room.
 *
 * Each screen already knows how to treat a player who is not involved right
 * now, so the audience is given a player who never is. Their buttons would do
 * nothing (see roomStore.setWatching), so in the talking games, where they are
 * votes and mics, the "audience-only" class in globals.css hides them. Boards
 * keep theirs, because turning the board or the map is part of watching.
 */
export default function AudienceStage({ room, holding, onShown }: { room: RoomState } & Pick<RoadmapBoardProps, 'holding' | 'onShown'>) {
  const active = room.players[room.activePlayerIndex] ?? room.players[0];
  const seated = room.players[0];
  const viewer = useMemo<Player>(
    () => ({ ...seated, id: 'audience', name: 'Audience', isHost: false, isLocal: false, score: 0, inventory: [], teamId: undefined, latecomer: undefined, eliminated: undefined }),
    // Only its shape matters, not whose it was copied from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seated?.id]
  );
  if (!active) return <Waiting room={room} />;

  const roomId = room.roomId;
  const talk = { room, activePlayer: active, myPlayer: viewer, isMyTurn: false, roomId };
  const quiet = (screen: React.ReactNode) => <div className="audience-only">{screen}</div>;

  const watch = { activePlayer: active, live: room.liveState ?? null, movingOnAt: room.phaseDeadline ?? null };
  const performing = PERFORMING[room.phase];
  if (performing) {
    return quiet(<SpectatorView {...watch} label={performing} />);
  }

  switch (room.phase) {
    case 'pitch_bird':
      return quiet(<BirdWatch {...watch} />);
    case 'trivia_showdown':
      return quiet(<QuizWatch room={room} {...watch} />);
    case 'chess_match':
      return <ChessGame room={room} myPlayer={viewer} roomId={roomId} />;
    case 'ludo_match':
      return <LudoGame room={room} myPlayer={viewer} roomId={roomId} />;
    case 'whot_match':
      return <WhotGame room={room} myPlayer={viewer} />;
    case 'words_match':
      return <WordsGame room={room} myPlayer={viewer} />;
    case 'roadmap_turn':
    case 'branch_choice':
    case 'peer_dare': {
      const dare = room.phase === 'peer_dare' ? room.currentDare : null, dared = room.players.find((p) => p.id === dare?.targetPlayerId);
      return (
        <>
          {dare && dared && (
            <Note>
              {dared.name}&apos;s dare: {dareBody(dare.dareText)}
            </Note>
          )}
          <RoadmapBoard room={room} activePlayer={active} canPlay={false} onNextTurn={noop} holding={holding} onShown={onShown} />
        </>
      );
    }
    case 'powerup_shop':
      return (
        <>
          <Note>The players are shopping for powerups before the next roll.</Note>
          <MapRenderer theme={room.theme || 'forest'} players={room.players} activePlayerId={active.id} defaultFollow="map" />
        </>
      );
    case 'truth_or_bluff':
      return quiet(<TruthOrBluffGame {...talk} />);
    case 'story_builder':
      return quiet(<StoryBuilderGame {...talk} />);
    case 'debate':
      return quiet(<DebateGame {...talk} />);
    case 'guess_the_voice':
      return quiet(<GuessTheVoiceGame {...talk} />);
    case 'roast_intermission':
      return quiet(<RoastIntermission room={room} activePlayer={active} myPlayer={viewer} replayClip={null} onFinishRoast={noop} />);
    case 'ai_master_round':
      return quiet(<AiMasterGame room={room} myPlayer={viewer} roomId={roomId} />);
    case 'truth_or_dare_round':
      return quiet(<TruthOrDareGame room={room} myPlayer={viewer} roomId={roomId} />);
    case 'team_battle_intro':
      return quiet(<TeamBattleIntro room={room} myPlayer={viewer} />);
    case 'team_battle_recap':
      return quiet(<TeamBattleRecap room={room} myPlayer={viewer} onGoHome={noop} />);
    case 'game_over':
      return <Winner room={room} />;
    default:
      return <Waiting room={room} />;
  }
}

/** Scores along the top, for the games that keep them. */
export function AudienceScores({ room }: { room: RoomState }) {
  const between: GamePhase[] = ['lobby', 'chess_match', 'ludo_match', 'whot_match', 'words_match', 'team_battle_intro', 'team_battle_recap', 'game_over'];
  if (between.includes(room.phase)) return null;
  if (room.roomType === 'team_battle') return <BattleScoreboard room={room} />;
  const active = room.players[room.activePlayerIndex];
  return (
    <ul className="flex gap-2 overflow-x-auto no-scrollbar">
      {room.players.map((p) => (
        <li
          key={p.id}
          className={`relative flex shrink-0 items-center gap-2 rounded-full border-2 bg-[#0d0c26] py-1 pl-1 pr-3.5 ${p.id === active?.id ? 'border-white' : 'border-white/20'}`}
        >
          <AvatarIllustration avatar={p.avatar} size="sm" />
          <span className="text-sm font-bold text-white">{p.name}</span>
          <span className="text-sm font-black tabular-nums text-partyYellow">
            {p.score}
            <span className="sr-only"> points</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-white/15 bg-slate-900/90 px-4 py-3 text-center text-sm font-bold text-white">{children}</p>
);

function Waiting({ room }: { room: RoomState }) {
  return (
    <div className="space-y-5 rounded-3xl border border-white/15 bg-slate-900/90 p-6 text-center">
      <Hourglass className="mx-auto h-10 w-10 text-partyYellow" />
      <div>
        <h2 className="text-xl font-black text-white">The next game has not started</h2>
        <p className="mt-1 text-sm text-slate-300">Stay here. It appears by itself when the host starts it.</p>
      </div>
      {room.players.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-4">
          {room.players.map((p) => (
            <li key={p.id} className="w-20">
              <AvatarIllustration avatar={p.avatar} size="md" />
              <p className="mt-1 truncate text-xs font-bold text-white">{p.name}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Winner({ room }: { room: RoomState }) {
  const team = room.roomType === 'team_battle' && room.winningTeam ? getTeam(room.winningTeam) : null;
  if (!room.winner) return <Waiting room={room} />;
  return (
    <div className="space-y-5 rounded-3xl border border-amber-400/50 bg-slate-900/90 p-6 text-center">
      <Trophy className="mx-auto h-14 w-14 text-partyYellow" />
      <h2 className="text-3xl font-black text-white">{team ? `${team.name} wins!` : `${room.winner.name} wins!`}</h2>
      <p className="text-sm font-bold text-partyCyan">{room.winner.score} points</p>
      {(room.awards ?? []).length > 0 && <AwardsCeremony awards={room.awards ?? []} players={room.players} />}
    </div>
  );
}
