'use client';

import React from 'react';
import type { RoomState } from '@/lib/types';
import { title } from '../fonts';
import Watching, { type WatchProps } from '../Watching';
import s from '../worlds.module.css';
import type { Beat } from './openQuiz';
import QuizView from './QuizView';

/** Somebody else's question. The room knows the answer only once they have given theirs, so nothing here can spoil it. */
export default function QuizWatch({ room, ...props }: WatchProps & { room: RoomState }) {
  const { activePlayer, live, fill } = props, trivia = room.triviaState ?? null;
  // Notes from the question before this one, or from somebody else's turn, say nothing about this one.
  const mine = live && live.playerId === activePlayer.id && live.prompt === trivia?.question ? live : null;
  const over = trivia?.phase === 'reveal' || typeof mine?.good === 'boolean', right = mine?.good ?? !!trivia?.winnerId;
  const beat: Beat = over ? (right ? 'correct' : 'wrong') : trivia?.buzzedPlayerId || mine?.detail?.startsWith('Buzzed') ? 'answering' : 'asking';
  const heard = /^heard: "(.*)"$/.exec(mine?.status ?? '')?.[1] ?? '';

  return (
    <QuizView
      question={trivia?.question ?? 'Here comes a question…'}
      asker={`A question for ${activePlayer.name}`}
      beat={beat}
      share={over ? 0 : 1 - (mine?.progress ?? 0)}
      said={heard}
      crowd={room.players.filter((p) => p.id !== activePlayer.id)}
      fill={fill}
    >
      {over ? (
        <>
          <h2 className={title.className}>{right ? `${activePlayer.name} got it!` : 'Not this time'}</h2>
          {trivia?.answer && <p>The answer {right ? 'is' : 'was'} {trivia.answer}.</p>}
          {trivia?.funFact && <p className={s.quiet}>{trivia.funFact}</p>}
        </>
      ) : (
        <>
          {beat === 'answering' && <h2 className={title.className}>{heard ? `“${heard}”` : 'They hit the buzzer!'}</h2>}
          <Watching {...props} doing={beat === 'answering' ? 'Answering now' : 'Do they know it?'} />
          {beat === 'asking' && <p className={s.quiet} data-players-only>If you know it, keep it to yourself for now.</p>}
        </>
      )}
    </QuizView>
  );
}
