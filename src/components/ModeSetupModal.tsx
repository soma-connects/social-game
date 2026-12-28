'use client';

import React, { useState } from 'react';
import { Bot, Check, Mic, Plus, Pointer } from 'lucide-react';
import {
  LanguageCode,
  MiniGameId,
  RoomState,
  TruthOrDareCategoryId,
  TruthOrDarePromptSource,
  TruthOrDareSelectionMode,
  TruthOrDareSettings,
} from '@/lib/types';
import { BOARD_MINI_GAMES, MINI_GAMES, TRUTH_OR_DARE_BLOCKED_MESSAGE, truthOrDareAllowed } from '@/lib/gameRules';
import { ROOM_VIBES, RoomVibeId } from '@/lib/roomVibes';
import { HOST_CHOICES, type HostChoice } from '@/lib/hostBeing';
import {
  TRUTH_OR_DARE_CATEGORIES,
  TRUTH_OR_DARE_PROMPT_SOURCES,
  TRUTH_OR_DARE_SELECTION_LABELS,
} from '@/lib/truthOrDareContent';
import { BotDifficulty, ChessGameMode, ChessTimeControl, VoiceNameSet } from '@/lib/chess/chessTypes';
import type { BotLevel } from '@/lib/table/tableTypes';
import { MOST_SEATS as MOST_WHOT } from '@/lib/whot/whotRules';
import { MOST_SEATS as MOST_WORDS } from '@/lib/words/wordsRules';
import { VOICE_NAME_SETS } from '@/lib/chess/voiceChess';
import { AVATARS } from '@/lib/gameContent';
import { socialArt, vibeArt } from '@/lib/gameIcons';
import type { BriefingId } from '@/lib/miniGameBriefings';
import GameIcon from './GameIcon';
import TruthOrDareIdeas from './TruthOrDareIdeas';
import Coin from './ui/Coin';
import Sheet from './ui/Sheet';
import { LOOKS } from './ui/looks';
import ui from './ui/ui.module.css';
import s from './setup/setup.module.css';
import { title as titleFont } from './worlds/fonts';

export type GameModeId =
  | 'board'
  | 'karaoke'
  | 'hangout'
  | 'ai_master'
  | 'truth_or_dare'
  | 'team_battle'
  | 'chess'
  | 'ludo'
  | 'whot'
  | 'words';

/**
 * What the host chose in the setup sheet, handed to the launcher.
 *
 * Each mode reads only its own key. The board and the AI Master push their
 * settings to the room as they are toggled — the deck and the vibe are shared
 * state everyone in the lobby can see — so they have nothing to carry here.
 */
export type ModeLaunchOptions = {
  chess?: {
    mode: ChessGameMode;
    timeControl: ChessTimeControl;
    botDifficulty: BotDifficulty;
    /** Set for Voice Chess, null for the ordinary game. */
    voiceNames: VoiceNameSet | null;
  };
  ludo?: { humanSeats: number };
  /** Whot and Words. `target` is hands to win, and only Whot has it. */
  table?: { bots: number; level: BotLevel; target: number };
};

const CHESS_FORMATS: { id: ChessGameMode; label: string; blurb: string }[] = [
  { id: '1v1', label: '1 v 1', blurb: 'Two humans' },
  { id: '2v2', label: '2 v 2', blurb: 'Teams confer' },
  { id: 'vs_ai', label: 'vs AI', blurb: 'Beat the bot' },
];

/**
 * People each chess format has to seat. The server fills sides from the roster
 * in order, so launching one short leaves a side nobody can move — 2 v 2 with
 * two players puts both on white, and 1 v 1 alone seats a placeholder opponent.
 */
const CHESS_SEATS: Record<ChessGameMode, number> = { '1v1': 2, '2v2': 4, vs_ai: 1 };

const TIME_CONTROLS: { id: ChessTimeControl; label: string; blurb: string }[] = [
  { id: 'bullet_1m', label: 'Bullet', blurb: '1 min' },
  { id: 'blitz_3m', label: 'Blitz', blurb: '3 min' },
  { id: 'blitz_5m', label: 'Blitz', blurb: '5 min' },
  { id: 'rapid_10m', label: 'Rapid', blurb: '10 min' },
  { id: 'casual', label: 'Casual', blurb: 'No clock' },
];

const BOT_LEVELS: { id: BotDifficulty; label: string; blurb: string }[] = [
  { id: 'cadet', label: 'Cadet', blurb: 'Learning' },
  { id: 'navigator', label: 'Navigator', blurb: 'Fair fight' },
  { id: 'commander', label: 'Commander', blurb: 'Sharp' },
  { id: 'overlord', label: 'Overlord', blurb: 'Brutal' },
];

const TABLE_LEVELS: { id: BotLevel; label: string }[] = [
  { id: 'easy', label: 'Learning' },
  { id: 'medium', label: 'Fair fight' },
  { id: 'hard', label: 'Sharp' },
];

const LANGUAGES: { id: LanguageCode; name: string }[] = [
  { id: 'english', name: 'English' },
  { id: 'spanish', name: 'Spanish' },
  { id: 'french', name: 'French' },
  { id: 'japanese', name: 'Japanese' },
  { id: 'korean', name: 'Korean' },
];

const MODE_TITLES: Record<GameModeId, { title: string; blurb: string }> = {
  board: { title: 'Board Game', blurb: 'Win mini-games, roll, and race across the galaxy.' },
  karaoke: { title: 'Karaoke Arcade', blurb: 'Not open yet.' },
  hangout: { title: 'Roast and open mic', blurb: 'Not open yet.' },
  ai_master: { title: 'AI Game Master', blurb: 'Tell the host who it is playing to.' },
  truth_or_dare: { title: 'Truth or Dare', blurb: 'The built-in deck, your own ideas, or both.' },
  team_battle: { title: 'Team Battle', blurb: 'Two crews, one series.' },
  chess: { title: 'Chess', blurb: 'Choose your opponent and your clock.' },
  ludo: { title: 'Ludo', blurb: 'Four colours round one board.' },
  whot: { title: 'Whot', blurb: 'Match the shape or the number. First out of cards wins.' },
  words: { title: 'Words', blurb: 'Seven letters each, one board to share.' },
};

interface ModeSetupModalProps {
  mode: GameModeId;
  room: RoomState;
  isHost: boolean;
  selectedLangs: LanguageCode[];
  onToggleLang: (id: LanguageCode) => void;
  selectedGames: MiniGameId[];
  onToggleMiniGame: (id: MiniGameId) => void;
  roomVibe: RoomVibeId;
  onSelectVibe: (id: RoomVibeId) => void;
  /** Who runs the AI Master's show. */
  hostChoice: HostChoice;
  onSelectHost: (id: HostChoice) => void;
  truthOrDareSettings: TruthOrDareSettings;
  onToggleTruthOrDareCategory: (id: TruthOrDareCategoryId) => void;
  onToggleTruthOrDareSpicy: () => void;
  onToggleTruthOrDareSelectionMode: (mode: TruthOrDareSelectionMode) => void;
  onSetTruthOrDarePromptSource: (source: TruthOrDarePromptSource) => void;
  onClose: () => void;
  onLaunch: (options: ModeLaunchOptions) => void;
}

/** Whose colours the sheet wears. */
const MODE_LOOKS: Record<GameModeId, BriefingId> = {
  board: 'board',
  karaoke: 'solfege',
  hangout: 'guess_the_voice',
  ai_master: 'ai_master',
  truth_or_dare: 'truth_or_dare',
  team_battle: 'team_battle',
  chess: 'chess',
  ludo: 'ludo',
  whot: 'whot',
  words: 'words',
};

const LUDO_SEATS = ['#e2483d', '#1fa35c', '#e0a92e', '#2f86d6'];

/** One question, with whatever shape of answer suits it. */
function Ask({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <section className={s.ask}>
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
      {children}
    </section>
  );
}

/** An answer with a line of explaining, and a tick for whether it is on. */
function Row({ on, lead, name, blurb, disabled, onClick }: { on: boolean; lead?: React.ReactNode; name: string; blurb: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}>
      {lead && <span data-on={on}>{lead}</span>}
      <span>
        <b>{name}</b>
        <small>{blurb}</small>
      </span>
      <span className={s.tick}>
        <Check strokeWidth={4} />
      </span>
    </button>
  );
}

export default function ModeSetupModal({
  mode,
  room,
  isHost,
  selectedLangs,
  onToggleLang,
  selectedGames,
  onToggleMiniGame,
  roomVibe,
  onSelectVibe,
  hostChoice,
  onSelectHost,
  truthOrDareSettings,
  onToggleTruthOrDareCategory,
  onToggleTruthOrDareSpicy,
  onToggleTruthOrDareSelectionMode,
  onSetTruthOrDarePromptSource,
  onClose,
  onLaunch,
}: ModeSetupModalProps) {
  const humanCount = room.players.length;

  // Chess. The server has always accepted these three; the lobby just never
  // asked, so every match was a 5-minute blitz against a Navigator bot.
  const [chessMode, setChessMode] = useState<ChessGameMode>(() =>
    humanCount >= 4 ? '2v2' : humanCount === 1 ? 'vs_ai' : '1v1'
  );
  const [timeControl, setTimeControl] = useState<ChessTimeControl>('blitz_5m');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('navigator');
  const [voiceChosen, setVoiceChosen] = useState<VoiceNameSet | null>(null);
  // One caller per side, so 2 v 2 stays tap-only whatever was picked before.
  const voiceNames =
    chessMode === '2v2' || (voiceChosen === 'friends' && humanCount < 2) ? null : voiceChosen;

  const chooseVoice = (set: VoiceNameSet | null) => {
    setVoiceChosen(set);
    // Calling a move takes longer than tapping one, so the fast clocks would
    // decide the match on time.
    if (set && timeControl !== 'casual') setTimeControl('rapid_10m');
  };

  // Re-derived every render rather than trusted from state, so a player leaving
  // while the sheet is open cannot leave a format picked that no longer fits.
  const chessReady = humanCount >= CHESS_SEATS[chessMode];

  // Ludo seats up to four; whatever is left over is filled with bots. A seat
  // can only be held for someone who is actually here.
  const maxSeats = Math.max(1, Math.min(4, humanCount));
  const [humanSeats, setHumanSeats] = useState(maxSeats);
  const seats = Math.min(humanSeats, maxSeats);

  // Whot and Words. Everybody here sits down first, as the server will do it,
  // and the computer can have any chair that is left.
  const most = mode === 'words' ? MOST_WORDS : MOST_WHOT;
  const sitting = room.players.filter((p) => p.connected !== false && !p.isLocal).slice(0, most);
  const [extra, setExtra] = useState(0);
  const bots = Math.max(sitting.length < 2 ? 1 : 0, Math.min(extra, most - sitting.length));
  const [level, setLevel] = useState<BotLevel>('medium');
  const [target, setTarget] = useState(1);

  const comingSoon = mode === 'karaoke' || mode === 'hangout';
  const blocked =
    comingSoon ||
    (mode === 'chess' && !chessReady) ||
    // Both mirror the server's own checks on truth_or_dare_start: a target needs
    // at least one other person to call on, and it is off in public rooms.
    (mode === 'truth_or_dare' && (humanCount < 2 || !truthOrDareAllowed(room)));
  const teamSetupStep = mode === 'team_battle' && room.roomType !== 'team_battle';
  const { title, blurb } = MODE_TITLES[mode];

  const launch = () => {
    onLaunch({
      chess: { mode: chessMode, timeControl, botDifficulty, voiceNames },
      ludo: { humanSeats: seats },
      table: { bots, level, target },
    });
  };

  const launchLabel = comingSoon ? 'Coming soon' : teamSetupStep ? 'Set up the crews' : 'Start the game';

  return (
    <Sheet
      title={title}
      sub={blurb}
      onClose={onClose}
      closeLabel="Close setup"
      look={LOOKS[MODE_LOOKS[mode]]}
      layer={70}
      foot={
        <button type="button" onClick={launch} disabled={blocked} className={`${ui.go} ${ui.wide} ${titleFont.className}`}>
          {launchLabel}
        </button>
      }
    >
      <div className={s.asks}>
        {comingSoon && <p>This mode is still being built. Pick another one for now.</p>}

        {/* ── Chess ─────────────────────────────────────────────────────── */}
        {mode === 'chess' && (
          <>
            <Ask title="Who are you playing?">
              <div className={s.switch}>
                {CHESS_FORMATS.map((f) => {
                  const short = humanCount < CHESS_SEATS[f.id];
                  return (
                    <button key={f.id} type="button" aria-pressed={chessMode === f.id} disabled={short} onClick={() => setChessMode(f.id)}>
                      {f.label}
                      <small>{short ? `Needs ${CHESS_SEATS[f.id]}` : f.blurb}</small>
                    </button>
                  );
                })}
              </div>
              {!chessReady && (
                <p className={ui.alert}>
                  {CHESS_FORMATS.find((f) => f.id === chessMode)?.label} needs {CHESS_SEATS[chessMode]} players and this room has {humanCount}. Pick
                  another format.
                </p>
              )}
            </Ask>

            <Ask
              title="How do you move?"
              hint={
                chessMode === '2v2'
                  ? 'Voice Chess is for 1 v 1 and vs AI.'
                  : 'Voice Chess gives every piece a name. Call “Apollo”, watch it rise, then say a number.'
              }
            >
              <div className={s.rows}>
                <Row on={!voiceNames} lead={<Pointer className="h-6 w-6" />} name="Tap the pieces" blurb="Classic chess" onClick={() => chooseVoice(null)} />
                {VOICE_NAME_SETS.map((set) => {
                  const alone = set.id === 'friends' && humanCount < 2;
                  return (
                    <Row
                      key={set.id}
                      on={voiceNames === set.id}
                      lead={<Mic className="h-6 w-6" />}
                      name={`Voice, ${set.label} names`}
                      blurb={alone ? 'Needs 2 players' : set.blurb}
                      disabled={chessMode === '2v2' || alone}
                      onClick={() => chooseVoice(set.id)}
                    />
                  );
                })}
              </div>
            </Ask>

            <Ask title="How long does each player get?">
              <div className={s.chips}>
                {TIME_CONTROLS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    aria-pressed={timeControl === tc.id}
                    aria-label={`${tc.label}, ${tc.blurb}`}
                    disabled={!!voiceNames && (tc.id === 'bullet_1m' || tc.id === 'blitz_3m')}
                    onClick={() => setTimeControl(tc.id)}
                  >
                    {tc.blurb}
                  </button>
                ))}
              </div>
            </Ask>

            {chessMode === 'vs_ai' && (
              <Ask title="How good is the computer?">
                <div className={s.switch}>
                  {BOT_LEVELS.map((lvl) => (
                    <button key={lvl.id} type="button" aria-pressed={botDifficulty === lvl.id} aria-label={`${lvl.label}: ${lvl.blurb}`} onClick={() => setBotDifficulty(lvl.id)}>
                      {lvl.blurb}
                    </button>
                  ))}
                </div>
              </Ask>
            )}
          </>
        )}

        {/* ── Ludo ──────────────────────────────────────────────────────── */}
        {mode === 'ludo' && (
          <Ask title="How many of you are playing?" hint="Tap the last seat taken by a person. The computer fills the rest.">
            <div className={s.seats}>
              {LUDO_SEATS.map((ink, i) => {
                const n = i + 1;
                const player = n <= seats ? room.players[i] : null;
                const face = player && ((AVATARS.find((a) => a.id === player.avatar.id) ?? player.avatar).faceUrl);
                return (
                  <button
                    key={ink}
                    type="button"
                    data-bot={!player}
                    aria-pressed={seats === n}
                    aria-label={n > maxSeats ? `${n} people: needs ${n} players` : `${n} ${n === 1 ? 'person' : 'people'}`}
                    disabled={n > maxSeats}
                    onClick={() => setHumanSeats(n)}
                    style={{ '--ink': ink } as React.CSSProperties}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <i>{player ? face ? <img src={face} alt="" /> : player.name.charAt(0) : <Bot className="h-7 w-7" />}</i>
                    <span>{player ? player.name : 'Computer'}</span>
                  </button>
                );
              })}
            </div>
            {/* Seats go to the roster in join order, so anyone past the count
                is not dealt in: they watch this match rather than play it. */}
            {seats < humanCount && (
              <p>
                {humanCount - seats} {humanCount - seats === 1 ? 'player sits' : 'players sit'} this one out.
              </p>
            )}
          </Ask>
        )}

        {/* ── Whot and Words ────────────────────────────────────────────── */}
        {(mode === 'whot' || mode === 'words') && (
          <>
            <Ask
              title="Who is at the table?"
              hint={sitting.length < most ? 'Tap an empty chair to seat the computer.' : 'Every chair is taken.'}
            >
              <div className={s.chairs} data-many={most > 4}>
                {Array.from({ length: most }, (_, i) => {
                  const player = sitting[i];
                  const bot = !player && i < sitting.length + bots;
                  const face = player && (AVATARS.find((a) => a.id === player.avatar.id) ?? player.avatar).faceUrl;
                  return (
                    <button
                      key={i}
                      type="button"
                      data-who={player ? 'person' : bot ? 'bot' : 'nobody'}
                      aria-pressed={!!player || bot}
                      aria-label={player ? player.name : bot ? 'The computer. Tap to empty this chair' : 'Empty chair. Tap to seat the computer'}
                      disabled={!!player || (bot && bots === 1 && sitting.length < 2)}
                      onClick={() => setExtra(bot ? bots - 1 : bots + 1)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <i>{player ? face ? <img src={face} alt="" /> : player.name.charAt(0) : bot ? <Bot className="h-7 w-7" /> : <Plus className="h-6 w-6" />}</i>
                      <span>{player ? player.name : bot ? 'Computer' : 'Empty'}</span>
                    </button>
                  );
                })}
              </div>
              {humanCount > sitting.length && (
                <p>
                  {humanCount - sitting.length} {humanCount - sitting.length === 1 ? 'player watches' : 'players watch'} this one.
                </p>
              )}
            </Ask>

            {bots > 0 && (
              <Ask title="How good is the computer?">
                <div className={s.switch}>
                  {TABLE_LEVELS.map((lvl) => (
                    <button key={lvl.id} type="button" aria-pressed={level === lvl.id} onClick={() => setLevel(lvl.id)}>
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </Ask>
            )}

            {mode === 'whot' && (
              <Ask title="How long do you want to play?">
                <div className={s.switch}>
                  <button type="button" aria-pressed={target === 1} onClick={() => setTarget(1)}>
                    One hand
                    <small>A few minutes</small>
                  </button>
                  <button type="button" aria-pressed={target === 2} onClick={() => setTarget(2)}>
                    First to two
                    <small>Win two hands</small>
                  </button>
                </div>
              </Ask>
            )}
          </>
        )}

        {/* ── AI Master ─────────────────────────────────────────────────── */}
        {mode === 'ai_master' && (
          <Ask title="Who is your game master?" hint={isHost ? HOST_CHOICES[hostChoice].blurb : `${HOST_CHOICES[hostChoice].label}, set by the host.`}>
            {isHost && (
              <div className={s.casts}>
                {(Object.keys(HOST_CHOICES) as HostChoice[]).map((id) => (
                  <button key={id} type="button" aria-pressed={id === hostChoice} onClick={() => onSelectHost(id)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/host/${id}.webp`} alt="" />
                    <b>{HOST_CHOICES[id].label}</b>
                  </button>
                ))}
              </div>
            )}
          </Ask>
        )}

        {mode === 'ai_master' && (
          <Ask
            title="Who is in this room?"
            hint={isHost ? 'The game master reads this to pick his tone and his games.' : `${ROOM_VIBES[roomVibe].label}, set by the host.`}
          >
            {isHost && (
              <div className={s.moods}>
                {Object.values(ROOM_VIBES).map((vibe) => (
                  <button key={vibe.id} type="button" aria-pressed={vibe.id === roomVibe} onClick={() => onSelectVibe(vibe.id)}>
                    <span data-art>
                      <GameIcon src={vibe.id === 'roast_room' ? socialArt('laugh') : vibeArt(vibe.id)} emoji={vibe.emoji} className="h-full w-full" />
                    </span>
                    <b>{vibe.label}</b>
                    <small>{vibe.blurb}</small>
                  </button>
                ))}
              </div>
            )}
          </Ask>
        )}

        {/* ── Truth or Dare ─────────────────────────────────────────────── */}
        {mode === 'truth_or_dare' && !truthOrDareAllowed(room) && (
          // The whole sheet, not one greyed-out tile: nothing on it applies, and
          // showing categories and an idea box in a room where the match cannot
          // start would invite people to fill in a form that goes nowhere.
          <Ask title="Friends only" hint={TRUTH_OR_DARE_BLOCKED_MESSAGE} />
        )}

        {mode === 'truth_or_dare' && truthOrDareAllowed(room) && (
          <>
            {humanCount < 2 && <p className={ui.alert}>Needs at least 2 players. This room has {humanCount}.</p>}

            <Ask title="Where do the questions come from?" hint={isHost ? undefined : 'Set by the host.'}>
              <div className={s.switch}>
                {(Object.keys(TRUTH_OR_DARE_PROMPT_SOURCES) as TruthOrDarePromptSource[]).map((source) => (
                  <button
                    key={source}
                    type="button"
                    aria-pressed={truthOrDareSettings.promptSource === source}
                    disabled={!isHost}
                    onClick={() => onSetTruthOrDarePromptSource(source)}
                  >
                    {TRUTH_OR_DARE_PROMPT_SOURCES[source].label}
                  </button>
                ))}
              </div>
              <p>{TRUTH_OR_DARE_PROMPT_SOURCES[truthOrDareSettings.promptSource ?? 'both'].blurb}</p>
            </Ask>

            <TruthOrDareIdeas
              roomId={room.roomId}
              counts={room.truthOrDareIdeas ?? { truth: 0, dare: 0 }}
              promptSource={truthOrDareSettings.promptSource ?? 'both'}
            />

            <Ask
              title="What are they about?"
              hint={
                !isHost
                  ? 'Set by the host.'
                  : truthOrDareSettings.promptSource === 'players'
                  ? 'For the built-in deck, which only steps in if the room runs out of its own ideas.'
                  : 'For the built-in deck. At least one stays on.'
              }
            >
              <div className={s.rows}>
                {TRUTH_OR_DARE_CATEGORIES.filter((c) => !c.spicy).map((category) => (
                  <Row
                    key={category.id}
                    on={truthOrDareSettings.categories.includes(category.id)}
                    name={category.label}
                    blurb={category.blurb}
                    disabled={!isHost}
                    onClick={() => onToggleTruthOrDareCategory(category.id)}
                  />
                ))}
                {/* Its own toggle rather than just another category: turning it
                    off by accident should not silently declaw the deck, so it
                    needs the deliberate second switch this puts on top. */}
                {TRUTH_OR_DARE_CATEGORIES.filter((c) => c.spicy).map((category) => (
                  <Row
                    key={category.id}
                    on={!!truthOrDareSettings.spicyEnabled && truthOrDareSettings.categories.includes(category.id)}
                    name={category.label}
                    blurb={category.blurb}
                    disabled={!isHost}
                    onClick={() => {
                      onToggleTruthOrDareSpicy();
                      if (!truthOrDareSettings.categories.includes(category.id)) {
                        onToggleTruthOrDareCategory(category.id);
                      }
                    }}
                  />
                ))}
              </div>
            </Ask>

            <Ask title="Who goes next?" hint={truthOrDareSettings.selectionModes.length > 1 ? 'Both are on, so rounds take turns between them.' : undefined}>
              <div className={s.rows}>
                {(Object.keys(TRUTH_OR_DARE_SELECTION_LABELS) as TruthOrDareSelectionMode[]).map((selMode) => (
                  <Row
                    key={selMode}
                    on={truthOrDareSettings.selectionModes.includes(selMode)}
                    name={TRUTH_OR_DARE_SELECTION_LABELS[selMode].label}
                    blurb={TRUTH_OR_DARE_SELECTION_LABELS[selMode].blurb}
                    disabled={!isHost}
                    onClick={() => onToggleTruthOrDareSelectionMode(selMode)}
                  />
                ))}
              </div>
            </Ask>
          </>
        )}

        {/* ── Board & Team Battle: the qualifying rounds ─────────────────── */}
        {(mode === 'board' || mode === 'team_battle') && (
          <>
            {teamSetupStep && (
              <p>
                This first step puts the room into two crews so everyone can arrange sides. Come back here to start the series once the crews are set.
              </p>
            )}

            {/* Board game only. The board can run six of the ten games — the
                other four need the whole room at once and belong to Team
                Battle — so listing all ten let a host pick a rotation the
                board would silently swap for Voice Arena. Team Battle drafts
                its own series on the next screen and never reads this list. */}
            {mode === 'board' && (
              <Ask title="Which mini-games can come up?" hint="Everyone plays one before each roll. At least one stays on.">
                <div className={s.rows}>
                  {MINI_GAMES.filter((game) => BOARD_MINI_GAMES.includes(game.id)).map((game) => (
                    <Row
                      key={game.id}
                      on={selectedGames.includes(game.id)}
                      lead={<Coin game={game.id} size={46} />}
                      name={game.label}
                      blurb={game.blurb}
                      onClick={() => onToggleMiniGame(game.id)}
                    />
                  ))}
                </div>
              </Ask>
            )}

            <Ask title="Which languages?" hint="For the words you have to say. Pick as many as you like.">
              <div className={s.chips}>
                {LANGUAGES.map((lang) => (
                  <button key={lang.id} type="button" aria-pressed={selectedLangs.includes(lang.id)} onClick={() => onToggleLang(lang.id)}>
                    {lang.name}
                  </button>
                ))}
              </div>
            </Ask>

            {mode === 'team_battle' && !teamSetupStep && <p className={ui.small}>You pick the games for the series on the next screen.</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}
