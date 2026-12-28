'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Coins, MessageCircle, Target, ThumbsDown, ThumbsUp } from 'lucide-react';
import { AiMasterState, Player, RoomState } from '@/lib/types';
import { STARTING_LIVES } from '@/lib/gameRules';
import { AI_MASTER_ITEMS, AI_MASTER_PASS_POINTS, AI_MASTER_VOTE_POINTS, AI_MASTER_VOTE_SWING, type AiMasterItem } from '@/lib/aiMasterShop';
import { TALK_BACK } from '@/lib/hostMoods';
import { HOST_CHOICES, type HostChoice } from '@/lib/hostBeing';
import { aiGameMaster } from '@/lib/aiGameMaster';
import { useCountdown } from '@/hooks/useCountdown';
import { useDictation } from '@/hooks/useDictation';
import { audioSFX } from '@/lib/audioFeedback';
import { roomStore } from '@/lib/roomStore';
import { titleFont } from './stage/Stage';
import { PickPlayer } from './stage/parts';
import w from './stage/shows.module.css';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';
import Speak from './worlds/Speak';
import HostView from './worlds/host/HostView';
import { moodOf } from './worlds/host/scene';
import world from './worlds/worlds.module.css';
import h from './worlds/host/host.module.css';

interface AiMasterGameProps {
  room: RoomState;
  myPlayer: Player;
  roomId: string;
  /** Fills the room's screen, rather than sitting in a page. */
  fill?: boolean;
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

/** The voice service takes no more than this at a time. */
const LONGEST_SPEECH = 390;

export default function AiMasterGame({ room, myPlayer, roomId, fill = false }: AiMasterGameProps) {
  const state = room.aiMasterState ?? null;
  const target = room.players.find((p) => p.id === state?.targetId) ?? null;
  const amTarget = !!state && myPlayer.id === state.targetId;
  const amEliminated = !!myPlayer.eliminated;

  /** What I say to the challenge, and what I say to him about it afterwards. */
  const answer = useDictation(roomId);
  const remark = useDictation(roomId);
  /** I have something to say to him. */
  const [talking, setTalking] = useState(false);
  const [saying, setSaying] = useState(false);
  /** What the host sells is a sheet of its own, so the challenge keeps the screen. */
  const [showShop, setShowShop] = useState(false);
  /** The answer has been sent and the AI Master is ruling on it. */
  const [submitting, setSubmitting] = useState(false);
  /** NEXT ROUND has been tapped and the host is writing the next challenge. */
  const [advancing, setAdvancing] = useState(false);
  const [bribeAmount, setBribeAmount] = useState(50);
  /** The price-list item waiting on a victim to be named. */
  const [choosingVictimFor, setChoosingVictimFor] = useState<AiMasterItem | null>(null);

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
   * have the host repeat itself every poll. When he calls somebody out he asks
   * the question as well, unless both together are too long to say.
   */
  const spokenRef = useRef<string | null>(null);
  useEffect(() => {
    const line = state?.hostLine;
    if (!line || spokenRef.current === line) return;
    spokenRef.current = line;
    const { mood } = moodOf(state, !!target?.eliminated, { settled: false, busy: null, hurry: 0 });
    const asking = mood === 'calling' || mood === 'hunting' || mood === 'teasing', whole = `${line} ${state.challenge}`;
    aiGameMaster.speak(asking && state.phase === 'announcing' && !state.chat && whole.length <= LONGEST_SPEECH ? whole : line, mood, state.being);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.hostLine]);
  // He does not keep talking to a room that has moved on to something else.
  useEffect(() => () => aiGameMaster.hush(), []);

  // Never leave the recogniser running when the round moves on underneath us,
  // and a tap that has been answered by the room moving on is no longer waiting.
  const { stop: stopAnswer, setText: setAnswer } = answer, { stop: stopRemark, setText: setRemark } = remark;
  useEffect(() => {
    stopAnswer();
    stopRemark();
    setAnswer('');
    setRemark('');
    setTalking(false);
    setSubmitting(false);
    setAdvancing(false);
  }, [state?.round, state?.phase, state?.targetId, stopAnswer, stopRemark, setAnswer, setRemark]);

  // He listens when somebody speaks to him. His own voice would also end up in their answer.
  useEffect(() => {
    if (answer.recording || remark.recording) aiGameMaster.hush();
  }, [answer.recording, remark.recording]);

  if (!state) {
    return (
      <HostView room={room} meId={myPlayer.id} busy={null} secondsLeft={null} heading="AI Master" sub="Getting ready" line="Give me a second. I am warming up." fill={fill}>
        <p className={world.quiet}>The first challenge is on its way.</p>
      </HostView>
    );
  }

  const submitAnswer = async () => {
    if (submitting) return;
    setSubmitting(true);
    answer.stop();
    audioSFX.playChoiSuccess();
    await roomStore.aiMasterRespond(roomId, answer.text.trim() || '(said nothing)');
    setSubmitting(false);
  };

  const talkBack = async () => {
    const text = remark.text.trim();
    if (saying || !text) return;
    setSaying(true);
    remark.stop();
    audioSFX.playPop();
    await roomStore.aiMasterSay(roomId, text);
    remark.setText('');
    setTalking(false);
    setSaying(false);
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
  const talked = state.talkedBack ?? {};
  /** He listens to anybody once a round is over. While the room votes, only the one being judged has nothing better to do. */
  const canTalk =
    (state.phase === 'verdict' || (state.phase === 'voting' && amTarget)) &&
    (talked[myPlayer.id] ?? 0) < TALK_BACK.perPlayer &&
    Object.values(talked).reduce((sum, n) => sum + n, 0) < TALK_BACK.perRound;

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
      : target?.eliminated
      ? `${name} is out`
      : `${name} bombed it`;
  const votes = `${votesIn} of ${eligibleVoters} votes in.`;

  return (
    <>
      <HostView
        room={room}
        meId={myPlayer.id}
        busy={submitting || saying ? 'judging' : advancing ? 'writing' : null}
        secondsLeft={secondsLeft}
        heading={`Round ${state.round}`}
        sub={state.styleLabel ?? CATEGORY_LABEL[state.category]}
        line={state.hostLine ?? `${name}, you are up.`}
        fill={fill}
        corner={
          !amEliminated && (
            <button type="button" data-players-only onClick={() => setShowShop(true)} aria-label={`Pay the host for a favour. You have ${myPlayer.score} points`}>
              <Coins aria-hidden="true" />
              {myPlayer.score}
            </button>
          )
        }
      >
        {/* Once it has been answered, what they said matters more than what was asked. */}
        {state.phase === 'voting' && <p className={h.asked}>{state.challenge}</p>}
        {state.phase === 'announcing' && (
          <>
            <p className={h.for}>{amTarget ? 'This one is yours' : `This one is for ${name}`}</p>
            <h2 className={`${world.ask} ${h.ask} ${titleFont.className}`} data-long={state.challenge.length > 70} data-huge={state.challenge.length > 125}>
              {state.challenge}
            </h2>
          </>
        )}

        {state.phase === 'announcing' &&
          (amTarget ? (
            <Speak mic={answer} ask="Tap the mic and answer him" send="Send" sending={submitting ? 'He is judging' : null} onSend={submitAnswer} max={600} />
          ) : (
            <p className={h.wait}>
              <b>{name} is answering</b>
              <span data-players-only>Listen in on the call.</span>
            </p>
          ))}

        {state.phase === 'voting' && (
          <>
            {state.response && (
              <p className={h.quote}>
                <small>{amTarget ? 'You said' : `${name} said`}</small>
                {state.response}
              </p>
            )}
            {amTarget ? (
              <p className={h.wait}>
                <b>{state.judged ? 'He has made up his mind' : 'He could not decide'}</b>
                <span>
                  {state.judged ? 'The room is deciding what it was worth.' : 'The room is deciding your fate.'} {votes}
                </span>
              </p>
            ) : (
              <>
                <div className={h.votes}>
                  <button type="button" onClick={() => castVote('pass')} aria-pressed={myVote === 'pass'} data-dim={myVote === 'fail'} className={titleFont.className} style={{ '--ink': '#5df0ac' } as React.CSSProperties}>
                    <ThumbsUp aria-hidden="true" />
                    Good
                  </button>
                  <button type="button" onClick={() => castVote('fail')} aria-pressed={myVote === 'fail'} data-dim={myVote === 'pass'} className={titleFont.className} style={{ '--ink': '#ff8fa0' } as React.CSSProperties}>
                    <ThumbsDown aria-hidden="true" />
                    Bad
                  </button>
                </div>
                <p className={world.quiet}>
                  {state.judged ? `Each vote moves ${name}'s points by ${AI_MASTER_VOTE_SWING}. He decides who survives.` : 'He could not rule on this one, so you decide. A tie counts as a fail.'}
                  {amEliminated && ' You are out, but your vote still counts.'} {votes}
                </p>
              </>
            )}
          </>
        )}

        {state.phase === 'verdict' && (
          <>
            <h2 className={titleFont.className}>{ending}</h2>
            {!talking && state.outcome === 'dodged' && <p>No points, and no heart lost. Say nothing twice in a row and it costs one.</p>}
            {!talking && state.outcome !== 'dodged' && state.outcome !== 'skipped' && (
              <p>
                {state.verdictBy === 'ai' ? 'The AI Master ruled.' : 'The AI Master could not rule, so the room decided.'}
                {state.voteSwing ? ` Your votes were worth ${state.voteSwing > 0 ? '+' : ''}${state.voteSwing} points.` : ''}
              </p>
            )}
          </>
        )}

        {/* A bought spotlight, shown to everyone — the person it points at should see who did it. */}
        {state.spotlight && !talking && (
          <p className={h.note}>
            <Target aria-hidden="true" />
            {state.spotlight.byName} paid {state.spotlight.price} points to put {state.spotlight.target === myPlayer.id ? 'you' : state.spotlight.targetName} on the spot next round.
          </p>
        )}

        {canTalk && talking ? (
          <>
            <Speak mic={remark} ask="Tap the mic and tell him" send="Tell him" sending={saying ? 'He heard that' : null} onSend={talkBack} max={TALK_BACK.length} />
            <button type="button" className={h.close} onClick={() => (remark.stop(), setTalking(false))}>
              Never mind
            </button>
          </>
        ) : (
          <div className={h.acts}>
            {state.phase === 'verdict' && myPlayer.isHost && (
              <button type="button" onClick={callNextRound} disabled={advancing} className={`${world.go} ${titleFont.className}`}>
                {advancing ? 'Writing the next one' : 'Next round'}
              </button>
            )}
            {canTalk && (
              <button type="button" data-players-only onClick={() => setTalking(true)} className={h.soft}>
                <MessageCircle aria-hidden="true" />
                {state.phase === 'voting' ? 'Plead with him' : 'Talk back to him'}
              </button>
            )}
          </div>
        )}
        {state.phase === 'verdict' && !myPlayer.isHost && !talking && <p className={world.quiet}>The next round starts on its own.</p>}
      </HostView>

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

              {myPlayer.isHost && (
                <section className={w.gamble}>
                  <h3 className={titleFont.className}>Who runs the show?</h3>
                  <p>Only you can see this, because it is your room. It counts from the next round.</p>
                  <div className={h.casts}>
                    {(Object.keys(HOST_CHOICES) as HostChoice[]).map((id) => (
                      <button key={id} type="button" aria-pressed={id === (room.hostChoice ?? 'surprise')} onClick={() => (audioSFX.playPop(), roomStore.setHostChoice(roomId, id))}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/host/${id}.webp`} alt="" />
                        <b>{HOST_CHOICES[id].label}</b>
                      </button>
                    ))}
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
