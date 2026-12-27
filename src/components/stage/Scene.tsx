import React from 'react';
import type { BriefingId } from '@/lib/miniGameBriefings';
import s from './stage.module.css';

/** The arcade's own pictures, for the games that stand on a pad in the lobby. */
const POSTERS: Partial<Record<BriefingId, string>> = { board: 'board', chess: 'chess', ludo: 'ludo', whot: 'whot', words: 'words', ai_master: 'ai', truth_or_dare: 'dare', team_battle: 'team' };

/** A game's own scenery, or one of the two nights that belong to no game. */
export type SceneId = BriefingId | 'roast' | 'win';

/** The planet each of the others is played over. Painted by tools/space-art/homes.mjs. */
const HOMES: Partial<Record<SceneId, string>> = {
  voice_arena: 'arena',
  solfege: 'karaoke',
  spelling_bee: 'bee',
  truth_or_bluff: 'bluff',
  story_builder: 'story',
  debate: 'debate',
  guess_the_voice: 'voice',
  shop: 'market',
  roast: 'roast',
  win: 'win',
  pitch_bird: 'bird',
  trivia_showdown: 'trivia',
  asteroid_defense: 'asteroid',
};

/** Paper falling at the end of a match. */
const CONFETTI = Array.from({ length: 44 }, (_, n) => ({ x: (n * 137.5) % 400, y: ((n * 89.3) % 620) * 0.75 }));

/** What is behind a game: the night sky, and the game's own world in it. A still picture, because the phone is busy listening. */
export default function Scene({ game, loud = 0, table }: { game: SceneId; loud?: number; table?: boolean }) {
  if (table) return <div className={`${s.scene} ${s.lamp}`} aria-hidden="true" />;
  const poster = game !== 'roast' && game !== 'win' && POSTERS[game];
  return (
    <div className={s.scene} style={{ '--loud': loud } as React.CSSProperties} aria-hidden="true">
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/posters/${poster}.webp`} alt="" />
      ) : (
        <div className={s.planet} data-of={game}>
          <i />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/space/homes/${HOMES[game]}.webp`} alt="" />
        </div>
      )}
      {game === 'roast' && <div className={s.spot} />}
      {game === 'shop' && (
        <svg className={s.lights} viewBox="0 0 400 170" preserveAspectRatio="xMidYMin slice">
          <path d="M-10 24q105 70 210 0t210 0" fill="none" stroke="#05060f" strokeWidth="2" />
          {Array.from({ length: 11 }, (_, i) => {
            const y = 32 + Math.abs(Math.sin(((i * 40) / 210) * Math.PI)) * 35;
            return (
              <g key={i} fill={['var(--glow)', 'var(--also)', '#5be7ff'][i % 3]}>
                <circle cx={i * 40} cy={y} r="13" fillOpacity="0.16" />
                <circle cx={i * 40} cy={y} r="4" />
              </g>
            );
          })}
        </svg>
      )}
      {game === 'win' && (
        <svg viewBox="0 0 400 620" preserveAspectRatio="xMidYMin slice">
          {CONFETTI.map((p, i) => (
            <rect key={i} x={p.x} y={p.y} width={5 + (i % 3) * 2} height={3 + (i % 4)} rx="1" fill={['var(--glow)', 'var(--also)', '#fff', '#2ee59d'][i % 4]} fillOpacity={0.8 - (p.y / 465) * 0.5} transform={`rotate(${(i * 47) % 180} ${p.x} ${p.y})`} />
          ))}
        </svg>
      )}
    </div>
  );
}
