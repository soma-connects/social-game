'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeftRight, Eye, Globe, HelpCircle, LockKeyholeOpen, MessageCircle, Shirt, Shuffle, ShieldAlert, Sparkles, VolumeX, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { AVATARS } from '@/lib/gameContent';
import { audioSFX } from '@/lib/audioFeedback';
import { MAX_PLAYERS, TEAMS } from '@/lib/gameRules';
import { setLobbyLook, useLobbyLook } from '@/lib/lobbyLook';
import { roomStore } from '@/lib/roomStore';
import { isMuted, safetyServerVersion, safetyVersion, subscribeSafety } from '@/lib/safety';
import { AvatarStyle, Player, RoomState } from '@/lib/types';
import { shareWatchLink } from '@/lib/watchLink';
import AvatarIllustration from '../AvatarIllustration';
import MicCheck from '../MicCheck';
import PlayerSafetyMenu from '../PlayerSafetyMenu';

/**
 * Build-stage switch. Avatars carry `unlockLevel`/`unlockCost` and the grid
 * shows the level badge, but nothing is actually gated yet. Flip this to
 * false to enforce it.
 */
const BUILD_MODE_UNLOCKS = true;

interface RoomSheetProps {
  room: RoomState;
  myPlayer: Player;
  onInvite: () => void;
  onOpenGuide?: () => void;
  onClose: () => void;
  /** Opened to check the mic, so start there. */
  toMic?: boolean;
  /** The typeface for headings. */
  titleClass: string;
}

/** Everything about the room and the people in it: who is here, invites, avatars, crews and the mic check. */
export default function RoomSheet({ room, myPlayer, onInvite, onOpenGuide, onClose, toMic, titleClass }: RoomSheetProps) {
  const [choosing, setChoosing] = useState(false);
  const [safetyTarget, setSafetyTarget] = useState<Player | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const look = useLobbyLook();
  // Mutes live outside React, so the faces have to be told when they change.
  useSyncExternalStore(subscribeSafety, safetyVersion, safetyServerVersion);
  const crews = room.roomType === 'team_battle';
  const { isHost } = myPlayer;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !safetyTarget) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, safetyTarget]);

  const mic = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (toMic) mic.current?.scrollIntoView({ block: 'center' });
  }, [toMic]);

  const pickAvatar = async (avatar: AvatarStyle) => {
    if (!BUILD_MODE_UNLOCKS && (myPlayer.level ?? 1) < (avatar.unlockLevel ?? 1)) return;
    setChoosing(false);
    await roomStore.setAvatar(room.roomId, myPlayer.id, avatar.id);
    audioSFX.playStreetVendorBell();
  };

  const card = (player: Player) => {
    const me = player.id === myPlayer.id;
    const team = crews ? TEAMS.find((t) => t.id === player.teamId) : undefined;
    const ink = team?.color ?? player.avatar.color ?? '#5be7ff';
    return (
      // `layout` and a stable key slide people between the crews on a shuffle.
      <motion.li
        layout
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        key={player.id}
        className={`relative flex min-w-0 flex-col items-center rounded-3xl px-2 pb-3 pt-4 text-center ${player.connected === false ? 'opacity-50' : ''}`}
        style={{ background: `radial-gradient(circle at 50% 30%, ${ink}55, #ffffff0a 75%)`, boxShadow: `inset 0 0 0 1.5px ${ink}66` }}
      >
        <AvatarIllustration avatar={player.avatar} variant="card" size="sm" />
        <p className="mt-2 w-full truncate text-sm font-extrabold text-white">{player.name}</p>
        <p className="text-xs font-bold text-slate-300">
          {[me && 'You', player.isHost && 'Host', player.isLocal && 'Shares a phone', player.connected === false && 'Away'].filter(Boolean).join(', ') ||
            `Level ${player.level ?? 1}`}
        </p>
        {!!player.vibeScore && <p className="text-xs font-bold text-pink-300">{player.vibeScore} vibe</p>}
        {!!player.badges?.length && <p className="w-full truncate text-xs font-bold text-partyYellow">{player.badges.slice(-2).join(', ')}</p>}
        {crews && isHost && (
          <button
            onClick={() => roomStore.switchTeam(room.roomId, player.id, player.teamId === 'red' ? 'blue' : 'red')}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/15 text-xs font-extrabold text-white active:scale-95"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> Switch side
          </button>
        )}
        {!me && (
          <button
            onClick={() => setSafetyTarget(player)}
            aria-label={`Mute or report ${player.name}`}
            className="absolute left-0 top-0 grid h-11 w-11 place-items-center text-slate-300 active:scale-90"
          >
            {isMuted(player.id) ? <VolumeX className="h-4 w-4 text-amber-300" /> : <ShieldAlert className="h-4 w-4" />}
          </button>
        )}
        {isHost && !player.isHost && (
          <button
            onClick={() => roomStore.kickPlayer(room.roomId, player.id, myPlayer.id)}
            aria-label={`Remove ${player.name}`}
            className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-red-300 active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </motion.li>
    );
  };

  const heading = `${titleClass} text-lg leading-tight text-white`;
  const wide = 'flex w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-extrabold transition active:scale-[0.98]';

  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-stretch sm:justify-start" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90%] w-full animate-fadeIn flex-col overflow-hidden rounded-t-[28px] bg-[#0c1026] shadow-2xl sm:max-h-none sm:max-w-md sm:rounded-none"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-4 sm:pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="min-w-0">
            <h2 id="room-sheet-title" className={`${titleClass} truncate text-xl leading-tight text-white`}>
              {choosing ? 'Choose your character' : `Room ${room.roomId}`}
            </h2>
            {!choosing && (
              <p className="text-sm font-bold text-slate-300">
                {room.players.length} of {MAX_PLAYERS} players here
              </p>
            )}
          </div>
          <button
            autoFocus
            onClick={choosing ? () => setChoosing(false) : onClose}
            aria-label={choosing ? 'Back to the room' : 'Close'}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 text-white active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {choosing ? (
            <div className="grid grid-cols-3 gap-3 pt-1">
              {AVATARS.map((avatar) => (
                <button
                  key={avatar.id}
                  onClick={() => void pickAvatar(avatar)}
                  aria-pressed={avatar.id === myPlayer.avatar.id}
                  className="flex min-w-0 flex-col items-center rounded-3xl px-1 pb-3 pt-3 text-center active:scale-95"
                  style={{
                    background: `radial-gradient(circle at 50% 30%, ${avatar.color}55, #ffffff0a 75%)`,
                    boxShadow: avatar.id === myPlayer.avatar.id ? '0 0 0 3px #FFD166' : `inset 0 0 0 1.5px ${avatar.color}66`,
                  }}
                >
                  <AvatarIllustration avatar={avatar} variant="card" size="sm" />
                  <span className="mt-2 w-full truncate text-xs font-extrabold text-white">{avatar.name}</span>
                  {(avatar.unlockLevel ?? 1) > (myPlayer.level ?? 1) && (
                    <span className="flex items-center gap-1 text-xs font-bold text-slate-300">
                      <LockKeyholeOpen className="h-3 w-3" /> Level {avatar.unlockLevel}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-6 pt-1">
              <div className="space-y-2.5">
                <button onClick={onInvite} className={`${wide} min-h-[52px] bg-[#2ee59d] text-base text-[#10131f]`}>
                  <MessageCircle className="h-5 w-5" /> Invite on WhatsApp
                </button>
                <button onClick={() => void shareWatchLink(room.roomId)} className={`${wide} bg-white/10 text-white`}>
                  <Eye className="h-4 w-4" /> Invite people to watch live
                </button>
              </div>

              {crews ? (
                <div className="space-y-5">
                  {TEAMS.map((team) => {
                    const members = room.players.filter((p) => p.teamId === team.id);
                    return (
                      <div key={team.id} className="space-y-2.5">
                        <h3 className={heading} style={{ color: team.color }}>
                          {team.name}
                        </h3>
                        {members.length ? (
                          <ul className="grid grid-cols-3 gap-2.5">{members.map(card)}</ul>
                        ) : (
                          <p className="text-sm font-bold text-slate-300">Nobody on this side yet.</p>
                        )}
                      </div>
                    );
                  })}
                  {isHost && (
                    <button
                      onClick={async () => {
                        audioSFX.playDiceRoll();
                        setShuffling(true);
                        await roomStore.balanceTeams(room.roomId);
                        setShuffling(false);
                      }}
                      disabled={shuffling || room.players.length < 2}
                      className={`${wide} bg-white text-[#10131f] disabled:opacity-50`}
                    >
                      <Shuffle className={`h-4 w-4 ${shuffling ? 'animate-spin' : ''}`} /> {shuffling ? 'Drawing the crews' : 'Shuffle the crews'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <h3 className={heading}>Who is here</h3>
                  <ul className="grid grid-cols-3 gap-2.5">{room.players.map(card)}</ul>
                </div>
              )}

              {isHost && room.players.length < MAX_PLAYERS && <AddPlayer roomId={room.roomId} />}

              <div className="space-y-2.5">
                <h3 className={heading}>You</h3>
                <button onClick={() => setChoosing(true)} className={`${wide} justify-start bg-white/10 !px-3 py-2 text-white`}>
                  <AvatarIllustration avatar={myPlayer.avatar} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-left">{myPlayer.avatar.name}</span>
                  <Shirt className="h-4 w-4" /> Change
                </button>
                <div ref={mic}>
                  <MicCheck />
                </div>
              </div>

              {isHost && (
                <div className="space-y-2.5">
                  <h3 className={`${heading} flex items-center gap-2`}>
                    <Globe className="h-5 w-5" /> {room.isPublic ? 'Open to anyone' : 'Invite only'}
                  </h3>
                  <p className="text-sm text-slate-300">
                    {room.isPublic
                      ? 'Anyone can find this room and join. Mics start muted and dares are off.'
                      : 'Only people with the code can join. Open it to fill empty seats with strangers.'}
                  </p>
                  <button
                    onClick={() => {
                      audioSFX.playTap();
                      void roomStore.setVisibility(room.roomId, !room.isPublic);
                    }}
                    className={`${wide} bg-white/10 text-white`}
                  >
                    {room.isPublic ? 'Make it invite only' : 'Open it to anyone'}
                  </button>
                </div>
              )}

              <div className="space-y-2.5 border-t border-white/10 pt-5">
                {onOpenGuide && (
                  <button onClick={onOpenGuide} className={`${wide} bg-white/10 text-white`}>
                    <HelpCircle className="h-4 w-4" /> How does this game work?
                  </button>
                )}
                <button onClick={() => setLobbyLook(look === 'pictures' ? '3d' : 'pictures')} className={`${wide} bg-white/10 text-white`}>
                  <Sparkles className="h-4 w-4" /> {look === 'pictures' ? 'Show the lobby in 3D' : 'Use still pictures (saves battery)'}
                </button>
                <button
                  onClick={() => {
                    roomStore.clearSession(room.roomId);
                    window.location.reload();
                  }}
                  className={`${wide} text-slate-300`}
                >
                  Not {myPlayer.name}? Join as someone else
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
      {safetyTarget && (
        <div onClick={(e) => e.stopPropagation()}>
          <PlayerSafetyMenu player={safetyTarget} roomId={room.roomId} onClose={() => setSafetyTarget(null)} />
        </div>
      )}
    </div>
  );
}

/** Pass and play: somebody without a phone of their own. The server only takes this from the host. */
function AddPlayer({ roomId }: { roomId: string }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    const result = await roomStore.addLocalPlayer(roomId, name.trim());
    if (result.error) {
      setError(result.error);
      return;
    }
    audioSFX.playChoiSuccess();
    setName('');
  };

  return (
    <form onSubmit={add} className="space-y-2">
      <label htmlFor="add-player" className="block text-sm font-extrabold text-white">
        Somebody without a phone? They can share yours.
      </label>
      <div className="flex gap-2">
        <input
          id="add-player"
          type="text"
          placeholder="Their name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
          className="h-12 min-w-0 flex-1 rounded-full border border-white/25 bg-black/40 px-5 text-base text-white placeholder-slate-400"
        />
        <button type="submit" disabled={!name.trim()} className="shrink-0 rounded-full bg-partyYellow px-6 text-sm font-extrabold text-partyDark disabled:opacity-50">
          Add
        </button>
      </div>
      {error && <p className="text-sm font-bold text-red-300">{error}</p>}
    </form>
  );
}
