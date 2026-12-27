'use client';

import React, { useState } from 'react';
import { Player, RoundResult } from '@/lib/types';
import { SHOP_ITEMS, describePerformance } from '@/lib/gameRules';
import { roomStore } from '@/lib/roomStore';
import { audioSFX } from '@/lib/audioFeedback';
import { powerupArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import Stage, { stage, titleFont } from './stage/Stage';
import Coin from './ui/Coin';
import ui from './ui/ui.module.css';
import { useCountdown } from '@/hooks/useCountdown';

/** Shown late rather than for the whole two minutes, so it reads as a nudge. */
const SHOP_COUNTDOWN_WITHIN_MS = 45_000;

interface PowerupShopProps {
  roomId: string;
  /** The shopper — every player buys for themselves, at the same time. */
  myPlayer: Player;
  /** This player's own mini-game result from the round just played. */
  myResult: RoundResult | null;
  /** Names still choosing, so nobody wonders what the hold-up is. */
  waitingOn: string[];
  /**
   * Epoch ms at which the shop closes itself and the board opens.
   *
   * Everyone shops at once, so one player who never presses done used to hold
   * the whole room. The server closes the shop on its own now; showing when
   * turns that from a hang into a wait with an end to it.
   */
  closingAt?: number | null;
  ready: boolean;
  onDone: () => void;
}

/**
 * Step 2 of the turn loop: the mini-game has banked points and locked in the
 * movement, and the player spends before they move.
 *
 * Points are the score as well as the currency, so buying is a genuine
 * trade-off rather than free progression.
 */
export default function PowerupShop({
  roomId,
  myPlayer,
  myResult,
  waitingOn,
  closingAt,
  ready,
  onDone,
}: PowerupShopProps) {
  const closingIn = useCountdown(closingAt, SHOP_COUNTDOWN_WITHIN_MS);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleBuy = async (itemId: string, price: number) => {
    if (myPlayer.score < price) return;
    setBusy(itemId);
    setError(null);
    const res = await roomStore.buyPowerup(roomId, myPlayer.id, itemId);
    setBusy(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    audioSFX.playPowerUpZap();
  };

  const steps = myResult?.steps ?? 1;
  const move = `${steps} space${steps === 1 ? '' : 's'}`;

  return (
    <Stage game="shop" className={stage.stall}>
      <div className={stage.awning} aria-hidden="true" />
      <header className={stage.sign}>
        <div>
          <h2 className={titleFont.className}><span className="whitespace-nowrap">Power-up</span> shop</h2>
          <p>Coins are your score too.</p>
        </div>
        <span className={stage.purse} aria-label={`You have ${myPlayer.score} coins`}>
          <i className={stage.penny} /> {myPlayer.score}
        </span>
      </header>

      {/* What the mini-game earned */}
      {myResult && (
        <div className={stage.earned}>
          <Coin game={myResult.game} size={40} />
          <p>
            {describePerformance(myResult.performance)} {myResult.pointsEarned > 0 && <b>+{myResult.pointsEarned} coins</b>}
          </p>
        </div>
      )}

      <div className={stage.shelf}>
        {SHOP_ITEMS.map((item) => {
          const owned = myPlayer.inventory.filter((i) => i === item.id).length;
          const short = item.price - myPlayer.score;
          return (
            <button key={item.id} type="button" onClick={() => handleBuy(item.id, item.price)} disabled={short > 0 || busy !== null} data-poor={short > 0} className={stage.slot}>
              {owned > 0 && (
                <span className={stage.have} aria-label={`You have ${owned}`}>
                  x{owned}
                </span>
              )}
              <span data-art>
                <GameIcon src={powerupArt(item.id)} emoji={item.icon} className="h-full w-full" eager />
              </span>
              <b>{item.name}</b>
              <small>{item.description}</small>
              <span className={stage.price}>
                {busy === item.id ? (
                  'Buying'
                ) : short > 0 ? (
                  `${short} more coins`
                ) : (
                  <>
                    <i className={stage.penny} /> {item.price}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className={stage.till}>
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        {ready ? (
          <div className={stage.waiting} role="status">
            <b>You are ready</b>
            {waitingOn.length > 0 ? `Still shopping: ${waitingOn.join(', ')}.` : 'Off we go.'}
            {waitingOn.length > 0 && closingIn !== null && ` The shop closes in ${closingIn}s.`}
          </div>
        ) : (
          <button type="button" onClick={onDone} data-tone="call" className={`${ui.go} ${ui.wide} ${titleFont.className}`}>
            Done, move {move}
          </button>
        )}
      </div>
    </Stage>
  );
}
