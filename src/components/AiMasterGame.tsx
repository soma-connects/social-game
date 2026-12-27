'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Ban, Handshake, Heart, ShoppingBag, Target, ThumbsDown, ThumbsUp } from 'lucide-react';
import { AiMasterState, Player, RoomState } from '@/lib/types';
import { STARTING_LIVES } from '@/lib/gameRules';
import { AI_MASTER_ITEMS, AI_MASTER_PASS_POINTS, AI_MASTER_VOTE_POINTS, AI_MASTER_VOTE_SWING, type AiMasterItem } from '@/lib/aiMasterShop';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { useCountdown } from '@/hooks/useCountdown';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { speechEngine } from '@/lib/speechService';
import { micStream } from '@/lib/micStream';
import Stage, { Hud, stage, titleFont } from './stage/Stage';
import { PickPlayer, SayIt } from './stage/parts';
import w from './stage/shows.module.css';
import Face from './ui/Face';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';

interface AiMasterGameProps {
  room: RoomState;
  myPlayer: Player;
  roomId: string;
}

const CATEGORY_LABEL: Record<AiMasterState['category'], string> = {
  truth: 'Truth',
  dare: 'Dare',
  bluff: 'Truth or bluff',
  trivia: 'Trivia',
  story: 'Story',
};

const BRIBE_ASKS: { id: 'skip' | 'life' | 'redirect'; label: string; blurb: string }[] = [
  { id: 'skip', label: 'Let me off', blurb: 'Pass this round without answering.' },
  { id: 'life', label: 'Sell me a life', blurb: 'Get one heart back.' },
  { id: 'redirect', label: 'Pick on them instead', blurb: 'Shove the challenge onto somebody else.' },
];

export default function AiMasterGame({ room, myPlayer, roomId }: AiMasterGameProps) {
  const state = room.aiMasterState ?? null;
  const target = room.players.find((p) => p.id === state?.targetId) ?? null;
  const amTarget = !!state && myPlayer.id === state.targetId;
  const amEliminated = !!myPlayer.eliminated;

  const [transcript, setTranscript] = useState('');
  /** The keyboard stays hidden until somebody asks for it. */
  const [showTyping, setShowTyping] = useState(false);
  const [listening, setListening] = useState(false);
  /** What the host sells is a sheet of its own, so the challenge keeps the screen. */
  const [showShop, setShowShop] = useState(false);
  /** The answer has been sent and the AI Master is ruling on it. */
  const [submitting, setSubmitting] = useState(false);
  /** NEXT ROUND has been tapped and the host is writing the next challenge. */
  const [advancing, setAdvancing] = useState(false);
  const [bribeAmount, setBribeAmount] = useState(50);
  /** The price-list item waiting on a victim to be named. */
  const [choosingVictimFor, setChoosingVictimFor] = useState<AiMasterItem | null>(null);
  const sessionRef = useRef<{ stop: () => void } | null>(null);

  /**
   * How long this beat has left.
   *
   * The game had no clock anywhere, so a room waiting on somebody could not
   * tell a player thinking from a player gone. Shown from thirty seconds out —
   * before that it is pressure nobody needs.
   */
  const secondsLeft = useCountdown(state?.deadline, 30_000);

  /**
   * Speak each new host line exactly once.
   *
   * The room re-renders on every snapshot, so keying off the text itself would
   * have the host repeat itself every poll.
   */
  const spokenRef = useRef<string | null>(null);
  useEffect(() => {
    const line = state?.hostLine;
    if (!line || spokenRef.current === line) return;
    spokenRef.current = line;
    aiGameMaster.speak(line);
  }, [state?.hostLine]);

  // Never leave the recogniser running when the round moves on underneath us.
  useEffect(() => {
    if (state?.phase !== 'announcing' && sessionRef.current) {
      sessionRef.current.stop();
      sessionRef.current = null;
      setListening(false);
    }
  }, [state?.phase]);

  useEffect(() => () => sessionRef.current?.stop(), []);

  // A tap that has been answered by the room moving on is no longer waiting.
  useEffect(() => {
    setSubmitting(false);
    setAdvancing(false);
  }, [state?.round, state?.phase]);

  if (!state) {
    return (
      <Stage game="ai_master">
        <div className={w.gap} />
        <p className={`${w.bubble} mt-6`}>Give me a second. I am warming up.</p>
      </Stage>
    );
  }

  const toggleMic = async () => {
    if (listening) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      setListening(false);
      return;
    }
    const accessError = await speechEngine.probeMicPermission();
    if (accessError) return;
    beginListening();
  };

  /** The actual session start, unconditional — toggleMic's stop guard lives above it. */
  const beginListening = () => {
    setListening(true);
    setTranscript('');
    sessionRef.current = speechEngine.listen({
      roomId: roomId,
      mode: 'dictation',
      targetWord: '',
      language: 'en-US',
      onResult: (res: any) => setTranscript(res.transcript ?? ''),
      onError: () => setListening(false),
    });
  };

  /** Restarts the mic with priority over the call. */
  const restartWithMicPriority = () => {
    micStream.setSpeechPriority(true);
    sessionRef.current?.stop();
    beginListening();
  };

  const submitAnswer = async () => {
    if (submitting) return;
    setSubmitting(true);
    sessionRef.current?.stop();
    sessionRef.current = null;
    setListening(false);
    audioSFX.playChoiSuccess();
    await roomStore.aiMasterRespond(roomId, transcript.trim() || '(said nothing)');
    setTranscript('');
    setSubmitting(false);
  };

  const callNextRound = async () => {
    if (advancing) return;
    setAdvancing(true);
    await roomStore.aiMasterNextRound(roomId);
    // On success the round changes and the effect above clears this; on a refusal
    // the button must not stay stuck.
    setAdvancing(false);
  };

  const castVote = async (verdict: 'pass' | 'fail') => {
    audioSFX.playChoiSuccess();
    await roomStore.aiMasterVote(roomId, verdict);
  };

  const offerBribe = async (ask: 'skip' | 'life' | 'redirect') => {
    setShowShop(false);
    audioSFX.playPowerUpZap();
    await roomStore.aiMasterBribe(roomId, bribeAmount, ask);
  };

  const buy = async (item: AiMasterItem, victimId?: string) => {
    setChoosingVictimFor(null);
    setShowShop(false);
    audioSFX.playPowerUpZap();
    await roomStore.aiMasterBuy(roomId, item.id, victimId);
  };

  /** Why an item cannot be bought right now, or null if it can. Mirrors the server's rules. */
  const blockedReason = (item: AiMasterItem): string | null => {
    if (myPlayer.score < item.price) return `Costs ${item.price}`;
    if (item.targetOnly && !amTarget) return 'On your round only';
    if (item.id === 'skip' && state.phase === 'verdict') return 'Too late now';
    if (item.id === 'redirect' && state.phase !== 'announcing') return 'You answered already';
    if (item.id === 'spotlight' && state.spotlight) return 'Already bought';
    if (item.id === 'life' && (myPlayer.lives ?? STARTING_LIVES) >= STARTING_LIVES) return 'Hearts are full';
    return null;
  };

  const victimChoices = room.players.filter(
    (p) => p.id !== myPlayer.id && !p.eliminated && p.connected !== false
  );

  const myVote = state.votes?.[myPlayer.id];
  const votesIn = Object.keys(state.votes ?? {}).length;
  const eligibleVoters = room.players.filter(
    (p) => p.id !== state.targetId && p.connected !== false
  ).length;
  const latestBribe = (state.bribes ?? [])[(state.bribes ?? []).length - 1];

  const name = target?.name ?? 'Somebody';
  const offer = Math.min(bribeAmount, Math.max(10, myPlayer.score));
  const most = Math.max(10, myPlayer.score);
  /** Says how it ended, not just whether. A player who paid their way out, one
      who said nothing, and one who earned a pass all used to read as SURVIVED. */
  const ending =
    state.outcome === 'dodged'
      ? `${name} did not show`
      : state.outcome === 'skipped'
      ? `${name} paid to get out`
      : state.passed
      ? `${name} survives`
      : `${name} bombed it`;

  return (
    <>
      <Stage game="ai_master" className={w.robot}>
        <Hud heading={`Round ${state.round}`} sub={state.styleLabel ?? CATEGORY_LABEL[state.category]} time={secondsLeft} hurry={10} />
        <div className={w.gap} />
        <p className={w.bubble}>{state.hostLine ?? `${name}, you are up.`}</p>

        <div className={stage.middle}>
          {state.phase === 'verdict' ? (
            <>
              {target && <Face avatar={target.avatar} size={112} ink={state.outcome === 'dodged' || state.outcome === 'skipped' ? '#ffd166' : state.passed ? '#2ee59d' : '#ff6b5e'} />}
              <h2 className={`${stage.ask} ${titleFont.className}`}>{ending}</h2>
              {state.outcome === 'dodged' && <p className={stage.say}>No points, and no heart lost. Say nothing twice in a row and it costs one.</p>}
              {state.outcome !== 'dodged' && state.outcome !== 'skipped' && (
                <p className={stage.say}>
                  {state.verdictBy === 'ai' ? 'The AI Master ruled.' : 'The AI Master could not rule, so the room decided.'}
                  {state.voteSwing ? ` Your votes were worth ${state.voteSwing > 0 ? '+' : ''}${state.voteSwing} points.` : ''}
                </p>
              )}
            </>
          ) : (
            <>
              <p className={stage.say}>{amTarget ? 'This one is yours' : `This one is for ${name}`}</p>
              <h2 className={`${stage.ask} ${titleFont.className}`} data-long="true">
                {state.challenge}
              </h2>
            </>
          )}
          {state.phase === 'voting' && state.response && (
            <p className={w.quote}>
              <small>{amTarget ? 'You said' : `${name} said`}</small>
              {state.response}
            </p>
          )}
        </div>

        <div className={stage.bottom}>
          {state.phase === 'announcing' &&
            (amTarget ? (
              // Typing is the escape hatch Debate and Story Builder have too.
              // Without it a player whose mic the transcriber could not follow
              // had no way to answer at all: the round timed out and the host
              // scored it as a dodge, which costs a life the second time.
              <SayIt
                value={transcript}
                onChange={setTranscript}
                recording={listening}
                onMic={toggleMic}
                typing={showTyping}
                onType={() => setShowTyping(true)}
                max={600}
                ask="Tap the mic and answer out loud"
                send={submitting ? 'The host is judging you' : "That's my answer"}
                onSend={submitAnswer}
                onClaimMic={restartWithMicPriority}
              />
            ) : (
              <p className={stage.waiting}>
                <b>{name} is answering</b>
                <span data-players-only>Listen in on the call.</span>
              </p>
            ))}

          {state.phase === 'voting' &&
            (amTarget ? (
              <p className={stage.waiting}>
                <b>{state.judged ? 'The host has made up its mind' : 'The host could not decide'}</b>
                {state.judged ? 'The room is deciding what it was worth.' : 'The room is deciding your fate.'} {votesIn} of {eligibleVoters} votes in.
              </p>
            ) : (
              <>
                <p className={stage.say}>
                  {state.judged ? '' : 'The host could not rule on this one. '}How was {name}?
                </p>
                <div className={stage.verdict}>
                  <button type="button" onClick={() => castVote('pass')} aria-pressed={myVote === 'pass'} data-dim={myVote === 'fail'} className={titleFont.className} style={{ background: '#2ee59d' }}>
                    <ThumbsUp aria-hidden="true" />
                    Good
                  </button>
                  <button type="button" onClick={() => castVote('fail')} aria-pressed={myVote === 'fail'} data-dim={myVote === 'pass'} className={titleFont.className} style={{ background: '#ff8f7d' }}>
                    <ThumbsDown aria-hidden="true" />
                    Bad
                  </button>
                </div>
                <p className={stage.hint}>
                  {state.judged ? `Each vote moves ${name}'s points by ${AI_MASTER_VOTE_SWING}. The host decides who survives.` : 'A tie counts as a fail.'}
                  {amEliminated && ' You are out, but your vote still counts.'} {votesIn} of {eligibleVoters} in.
                </p>
              </>
            ))}

          {state.phase === 'verdict' &&
            (myPlayer.isHost ? (
              <button type="button" onClick={callNextRound} disabled={advancing} className={`${ui.go} ${titleFont.className}`}>
                {advancing ? 'Writing the next one' : 'Next round'}
              </button>
            ) : (
              <p className={stage.waiting}>Waiting for the host to call the next round</p>
            ))}

          {/* What was just bought or offered. Public on purpose — the joke is everyone seeing you try. */}
          {latestBribe && (
            <p className={w.told}>
              {latestBribe.accepted ? <Handshake aria-hidden="true" /> : <Ban aria-hidden="true" />}
              {latestBribe.hostLine}
            </p>
          )}
          {/* A bought spotlight, shown to everyone — the person it points at should see who did it. */}
          {state.spotlight && (
            <p className={w.told}>
              <Target aria-hidden="true" />
              {state.spotlight.byName} paid {state.spotlight.price} points to put {state.spotlight.target === myPlayer.id ? 'you' : state.spotlight.targetName} on the spot next round.
            </p>
          )}

          {/* Hearts are the whole point of the mode, so they stay on screen */}
          <ul className={w.stakes}>
            {room.players.map((player) => {
              const isTarget = player.id === state.targetId;
              const out = !!player.eliminated;
              const lives = player.lives ?? STARTING_LIVES;
              return (
                <li key={player.id} data-out={out}>
                  <Face avatar={player.avatar} size={54} talking={isTarget && state.phase !== 'verdict'} />
                  <b>{player.id === myPlayer.id ? 'You' : player.name}</b>
                  {out ? (
                    <small>Out, still voting</small>
                  ) : (
                    <span className={w.hearts} role="img" aria-label={`${lives} of ${STARTING_LIVES} hearts`}>
                      {Array.from({ length: STARTING_LIVES }, (_, i) => (
                        <Heart key={i} data-on={i < lives} />
                      ))}
                    </span>
                  )}
                  <small>{player.score} points</small>
                  {/*
                    The host's bias, made visible.

                    It was already real — the grudged player is drawn twice as
                    often and the favoured one less — and it was already
                    documented as being public. It just was not shown
                    anywhere, so a player picked on three rounds running had
                    no way to read it as the host having a personality rather
                    than the game being broken.
                  */}
                  {player.id === state.favorId && !out && (
                    <em data-pet="true" title="The host has taken a liking to them, so they come up less often">
                      Host&apos;s pet
                    </em>
                  )}
                  {player.id === state.grudgeId && !out && <em title="The host has it in for them, so they come up twice as often">Marked</em>}
                </li>
              );
            })}
          </ul>

          {!amEliminated && (
            <button type="button" data-players-only onClick={() => setShowShop(true)} className={ui.soft}>
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              Pay the host for a favour
            </button>
          )}
        </div>
      </Stage>

      {showShop && !amEliminated && (
        <Sheet
          title={choosingVictimFor ? (choosingVictimFor.id === 'spotlight' ? 'Who does the host go after next?' : 'Who gets your challenge?') : 'Pay the host'}
          sub={choosingVictimFor ? `${choosingVictimFor.label}, ${choosingVictimFor.price} points` : `You have ${myPlayer.score} points. Surviving a round pays ${AI_MASTER_PASS_POINTS}, judging one pays ${AI_MASTER_VOTE_POINTS}.`}
          look={LOOKS.ai_master}
          onClose={() => {
            setShowShop(false);
            setChoosingVictimFor(null);
          }}
        >
          {choosingVictimFor ? (
            <div className="grid gap-3">
              {victimChoices.length === 0 ? <p className={ui.small}>Nobody else is around to pick on.</p> : <PickPlayer players={victimChoices} onPick={(id) => buy(choosingVictimFor, id)} />}
              <button type="button" onClick={() => setChoosingVictimFor(null)} className={ui.link}>
                Never mind
              </button>
            </div>
          ) : (
            <>
              <div className={w.wares}>
                {AI_MASTER_ITEMS.map((item) => {
                  const blocked = blockedReason(item);
                  return (
                    <button key={item.id} type="button" onClick={() => (item.needsVictim ? setChoosingVictimFor(item) : buy(item))} disabled={!!blocked} className={w.ware}>
                      <b>{item.label}</b>
                      <small>{item.blurb}</small>
                      <em>{blocked ?? item.price}</em>
                    </button>
                  );
                })}
              </div>

              {/* The gamble. Cheaper to try, and the host may just take the money. */}
              {state.phase !== 'verdict' && (
                <section className={w.gamble}>
                  <h3 className={titleFont.className}>Or try a bribe</h3>
                  <p>Offer what you like. If the host says no it keeps a third, and the whole room hears about it.</p>
                  <div className={w.slide} style={{ '--at': `${((offer - 10) / Math.max(1, most - 10)) * 100}%` } as React.CSSProperties}>
                    <input type="range" min={10} max={most} step={10} value={offer} onChange={(e) => setBribeAmount(Number(e.target.value))} aria-label="How much to offer" />
                    <output className={titleFont.className}>{offer}</output>
                  </div>
                  <div className={w.wares}>
                    {BRIBE_ASKS.map((ask) => {
                      const mine = ask.id === 'life' || amTarget;
                      return (
                        <button key={ask.id} type="button" onClick={() => offerBribe(ask.id)} disabled={myPlayer.score < bribeAmount || !mine} className={w.ware}>
                          <b>{ask.label}</b>
                          <small>{ask.blurb}</small>
                          <em>{!mine ? 'On your round only' : myPlayer.score < bribeAmount ? 'Not enough' : 'Offer'}</em>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
