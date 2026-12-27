'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Loader2, Mic, MicOff, PhoneCall, PhoneOff, VolumeX } from 'lucide-react';
import { Player } from '@/lib/types';
import { voiceChat, VoiceState } from '@/lib/voiceChat';
import { joinVoiceCall, nobodyHearsMe, toggleVoiceMute } from '@/lib/voiceCallActions';
import { isMuted, safetyServerVersion, safetyVersion, shouldSilence, subscribeSafety } from '@/lib/safety';
import PlayerSafetyMenu from './PlayerSafetyMenu';
import s from './room/room.module.css';
import Face from './ui/Face';
import ui from './ui/ui.module.css';
import { title, words } from './worlds/fonts';

interface VoiceCallBarProps {
  roomId: string;
  players: Player[];
  myPlayer: Player;
  /** Ducks everyone else while the local player is being scored. */
  duckRemote: boolean;
  /** Closes this player's mic while somebody else is performing. */
  autoMute: boolean;
  /** Shrinks to a status line so it stops competing with the live round. */
  compact?: boolean;
  /** Connects the call without waiting for a tap, once the match is running. */
  autoJoin?: boolean;
  /**
   * Whether this player has consented to sending their microphone.
   *
   * False in a public room until they say otherwise. The bar then keeps the mic
   * closed and offers the switch, rather than opening it and telling them after.
   */
  micLive?: boolean;
  /** Records the consent, so it survives a refresh and the room can see it. */
  onMicOptIn?: (optIn: boolean) => void;
  /**
   * Whether this is a public room.
   *
   * Only there does the mute button double as a consent record. In a private
   * room muting stays what it has always been — a local, instant toggle with no
   * server round trip and nothing published about who has gone quiet.
   */
  isStranger?: boolean;
}

/**
 * Collapses to a single status line while a round is being scored. Joining or
 * leaving the call mid-attempt is not something anyone does, and the full bar
 * was ~106px of the phone screen competing with the challenge itself.
 */
export default function VoiceCallBar({
  roomId,
  players,
  myPlayer,
  duckRemote,
  autoMute,
  compact = false,
  autoJoin = false,
  micLive = true,
  onMicOptIn,
  isStranger = false,
}: VoiceCallBarProps) {
  const [state, setState] = useState<VoiceState>(voiceChat.getState());
  const [joining, setJoining] = useState(false);
  /**
   * Whose mute/report menu is open.
   *
   * Lives on the call bar because it is the one place every device sees every
   * other voice during play. The only other way in was the desktop sidebar,
   * which does not render below 1024px — so on a phone there was no way to
   * mute or report anybody at all.
   */
  const [safetyTarget, setSafetyTarget] = useState<Player | null>(null);

  useEffect(() => voiceChat.subscribe(setState), []);

  // Keep the mesh in step with who is actually in the room.
  useEffect(() => {
    if (voiceChat.isJoined()) {
      voiceChat.syncPeers(players.map((p) => p.id));
    }
  }, [players]);

  // Leave the call when the player leaves the game.
  useEffect(() => () => voiceChat.leave(), []);

  // While the arena is listening, drop everyone else to a murmur so the speech
  // recogniser picks up this player rather than the rest of the room.
  useEffect(() => {
    voiceChat.setRemoteVolume(duckRemote ? 0.15 : 1);
  }, [duckRemote]);

  // Push this viewer's mute and block lists down to the audio layer.
  //
  // Re-sent whenever either the lists or the roster change, because a blocked
  // player rejoining creates a fresh peer connection that knows nothing about
  // an earlier decision. Sending the whole set every time makes that free.
  useSyncExternalStore(subscribeSafety, safetyVersion, safetyServerVersion);
  useEffect(() => {
    voiceChat.setSilencedPeers(players.filter(shouldSilence).map((player) => player.id));
  }, [players, safetyVersion()]);

  // Voice-first turn gating.
  //
  // The game is meant to be talked over, but not *while* someone is being
  // scored — a room laughing into their mics is what the recogniser hears
  // instead of the performer. So during an attempt everyone else is closed,
  // and the reaction buttons carry the room for those few seconds. When the
  // roast opens, mics come back and people talk again.
  //
  // Delegated to voiceChat rather than tracked here: this component can
  // remount mid-call, and "the app muted this, not the player" has to survive
  // that or an auto-mute can get stuck with nothing left able to clear it.
  useEffect(() => {
    voiceChat.applyAutoMute(autoMute);
  }, [autoMute, state.status]);

  // Consent gate on the outgoing microphone.
  //
  // An effect rather than a one-off at join time, so revoking consent mid-call
  // closes the mic immediately and a reconnect cannot come back up hot in a
  // room the player never agreed to talk in.
  useEffect(() => {
    voiceChat.setMicConsent(micLive);
  }, [micLive, state.status]);

  const handleJoin = async () => {
    setJoining(true);
    try {
      await joinVoiceCall(roomId, myPlayer.id, players.map((p) => p.id), micLive);
    } finally {
      setJoining(false);
    }
  };

  /**
   * Prompt to join, rather than joining silently.
   *
   * Auto-join looked like the right call for a voice game — hearing each other
   * is the point. In practice it was the cause of the "I had to leave and
   * rejoin before I could hear anyone" bug: joining from an effect is not a
   * user gesture, so the browser refused to play any incoming audio and the
   * player sat on a healthy call in silence.
   *
   * A button press is a gesture. Making the join deliberate both answers the
   * request for a prompt and removes the condition that broke playback, which
   * is why this is a fix and not just a preference.
   */
  const shouldPrompt = autoJoin && state.status === 'off' && !joining;

  // A failed join must not lock the feature out for the session — a permission
  // prompt gets dismissed by accident all the time.
  const retry = () => {
    void handleJoin();
  };

  const isLive = state.status === 'live';
  const speakingIds = new Set(state.peers.filter((p) => p.speaking).map((p) => p.playerId));
  const connectedIds = new Set(
    state.peers.filter((p) => p.connection === 'connected').map((p) => p.playerId)
  );

  const notReachingAnyone = nobodyHearsMe(state);

  const safetyMenu = safetyTarget && (
    <PlayerSafetyMenu player={safetyTarget} roomId={roomId} onClose={() => setSafetyTarget(null)} />
  );

  /** Another player's face on the bar — one tap opens mute, block and report. */
  const peerButton = (player: Player) => {
    const near = connectedIds.has(player.id);
    return (
      <button
        key={player.id}
        type="button"
        onClick={() => setSafetyTarget(player)}
        data-near={near}
        aria-label={`Mute or report ${player.name}`}
        title={`${player.name}${near ? '' : ' (connecting)'}. Tap to mute or report`}
      >
        <Face avatar={player.avatar} size={34} talking={speakingIds.has(player.id)} />
        {isMuted(player.id) && (
          <em>
            <VolumeX />
          </em>
        )}
      </button>
    );
  };
  const others = players.filter((p) => p.id !== myPlayer.id);
  const connecting = joining || state.status === 'connecting';
  const alone = players.length < 2;

  const joinButton = (
    <button
      type="button"
      onClick={compact ? handleJoin : retry}
      disabled={connecting || alone}
      title={alone ? 'Opens once someone else is in the room' : undefined}
      data-tone="join"
      className={s.pill}
    >
      {connecting ? <Loader2 className="animate-spin" /> : <PhoneCall />}
      {connecting ? 'Connecting' : state.status === 'error' ? 'Try again' : 'Join the call'}
    </button>
  );

  // Mid-attempt: one status line, not the full bar. It keeps the other
  // players' faces, small, because a round is exactly when somebody on the
  // call is most likely to need muting.
  if (compact) {
    return (
      <div className={`${ui.kit} ${s.call} ${words.className}`} data-small="true">
        <p>
          <span className={s.lamp} data-on={isLive} />
          {!isLive ? 'Not on the call' : state.muted ? 'Your mic is resting' : 'Your mic is on'}
        </p>
        {isLive && others.length > 0 && <div className={s.voices}>{others.map(peerButton)}</div>}
        {/* Off the call mid-round used to be a dead end: this line said
            "Group voice off" with nothing to press. The performer is left
            alone, since connecting mid-attempt would fight their scoring mic. */}
        {!isLive && !duckRemote && <div className={s.callEnds}>{joinButton}</div>}
        {safetyMenu}
      </div>
    );
  }

  // Everyone is here but nobody is on the call yet. This is deliberately loud:
  // it is the difference between a voice party game and a silent one.
  if (shouldPrompt) {
    return (
      <button type="button" onClick={handleJoin} className={`${s.invite} ${words.className}`}>
        <span className={s.crowd}>
          {others.slice(0, 3).map((p) => (
            <Face key={p.id} avatar={p.avatar} size={42} />
          ))}
        </span>
        <span>
          <b className={title.className}>Join the call</b>
          <small>
            {players.length} of you are here. Tap to talk and hear everyone.
          </small>
        </span>
        <PhoneCall />
      </button>
    );
  }

  return (
    <div className={`${ui.kit} ${s.call} ${words.className}`}>
      {/* Public room, microphone still closed. Deliberately the loudest thing
          in the bar: a player who does not realise their mic is off will think
          the game is broken, and one who does not realise it is ON has had
          something taken from them. */}
      {!micLive && (
        <div className={s.note}>
          <span>Your mic is off. Nobody can hear you.</span>
          <button
            type="button"
            onClick={() => {
              // Applied locally first, then recorded. The record is a server
              // round trip and the microphone should open on the tap, not a
              // poll later.
              voiceChat.setMicConsent(true);
              voiceChat.setMuted(false);
              onMicOptIn?.(true);
            }}
          >
            Turn on
          </button>
        </div>
      )}

      {/* The call is up but the browser refused to play incoming audio. Without
          this the player just hears nothing and has no idea why. */}
      {state.audioBlocked && (
        <div className={s.note}>
          <span>Your browser is keeping the call quiet.</span>
          <button type="button" onClick={() => voiceChat.resumeAudio()}>
            Tap to hear
          </button>
        </div>
      )}

      {/* Connected and unmuted, but measured zero bytes actually leaving the
          device for every peer — the exact "they can't hear me" report that
          every other signal here reads as healthy. */}
      {notReachingAnyone && (
        <div className={s.note} data-bad="true" role="alert">
          <span>
            Nobody is getting your voice. Allow the mic for this site, close other apps that use it, then leave the call and join again.
          </span>
        </div>
      )}

      <p>
        <span className={s.lamp} data-on={isLive} />
        <span>
          {isLive ? 'On the call' : connecting ? 'Connecting' : 'The call'}
          <small>
            {isLive
              ? `${connectedIds.size} of ${others.length} connected`
              : alone
                ? 'Opens when a friend joins'
                : 'Talk while you play'}
          </small>
        </span>
      </p>

      {/* Who is talking right now */}
      {isLive && (
        <div className={s.voices}>
          <span title={`${myPlayer.name} (you)`}>
            <Face avatar={myPlayer.avatar} size={34} talking={state.speaking} />
          </span>
          {others.map(peerButton)}
        </div>
      )}

      <div className={s.callEnds}>
        {isLive ? (
          <>
            <button
              type="button"
              onClick={() => {
                // Un-muting by hand IS opting in, so it records consent rather
                // than slipping past the public-room default. Muting by hand
                // withdraws it, so the end of the next round cannot re-open it.
                toggleVoiceMute({ isStranger, micLive, onMicOptIn });
              }}
              data-tone={state.muted ? 'muted' : 'live'}
              data-round="true"
              aria-label={state.muted ? 'Unmute' : 'Mute'}
              title={state.muted ? 'Unmute' : 'Mute'}
              className={s.pill}
            >
              {state.muted ? <MicOff /> : <Mic />}
            </button>
            <button type="button" onClick={() => voiceChat.leave()} data-round="true" aria-label="Leave the call" title="Leave the call" className={s.pill}>
              <PhoneOff />
            </button>
          </>
        ) : (
          joinButton
        )}
      </div>

      {state.error && (
        <div className={s.note} data-bad="true" role="alert">
          <span>{state.error}</span>
        </div>
      )}
      {safetyMenu}
    </div>
  );
}
