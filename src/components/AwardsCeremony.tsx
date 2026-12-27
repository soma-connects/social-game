'use client';

import React, { useEffect, useState } from 'react';
import { Bomb, Crown, Flame, Laugh, LucideIcon, Medal, Rocket, Star, Target } from 'lucide-react';
import type { Award } from '@/lib/gameRules';
import type { Player } from '@/lib/types';
import { titleFont } from './stage/Stage';
import w from './stage/shows.module.css';
import Face from './ui/Face';
import ui from './ui/ui.module.css';

/** What each prize is for, by the ids in gameRules. */
const BADGES: Record<string, LucideIcon> = { mvp: Crown, hottest: Flame, crowd: Laugh, consistent: Target, highlight: Star, comeback: Rocket, wahala: Bomb };

/**
 * The closing awards, revealed one at a time.
 *
 * A match already knows who was funniest, who choked and who clawed their way
 * back, and until now it threw all of it away and printed a single winner. The
 * argument this starts is the reason people play a party game to the end, so it
 * is worth more than the scoreboard it replaces.
 *
 * Revealed on a stagger rather than all at once: six cards appearing together
 * is a table, and nobody reads a table out loud.
 */
export default function AwardsCeremony({
  awards,
  players,
}: {
  awards: Award[];
  players: Player[];
}) {
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    if (revealed >= awards.length) return;
    const timer = setTimeout(() => setRevealed((n) => n + 1), revealed === 0 ? 400 : 900);
    return () => clearTimeout(timer);
  }, [revealed, awards.length]);

  if (awards.length === 0) return null;

  const byId = new Map(players.map((player) => [player.id, player]));
  const allShown = revealed >= awards.length;

  return (
    <section className={w.prizes}>
      <header>
        <h3 className={titleFont.className}>Prizes of the night</h3>
        {!allShown && (
          <button type="button" onClick={() => setRevealed(awards.length)} className={ui.link}>
            Show them all
          </button>
        )}
      </header>
      <ul>
        {awards.slice(0, revealed).map((award) => {
          const player = byId.get(award.playerId);
          const Badge = BADGES[award.id] ?? Medal;
          return (
            <li key={award.id} className="animate-fadeIn" style={{ '--ink': award.color } as React.CSSProperties}>
              {player ? <Face avatar={player.avatar} size={60} ink={award.color} /> : <span />}
              <div>
                <b>
                  {award.playerName}, {award.title}
                </b>
                <small>{award.detail}</small>
              </div>
              <Badge aria-hidden="true" strokeWidth={2.4} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
