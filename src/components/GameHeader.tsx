'use client';

import React, { useState } from 'react';
import { HelpCircle, Home, LogOut, Mic, MicOff, MoreVertical, Send, Volume2, VolumeX } from 'lucide-react';
import { audioSFX } from '@/lib/audioFeedback';
import { speechEngine } from '@/lib/speechService';
import { micStream } from '@/lib/micStream';
import { MapTheme } from '@/lib/types';
import ThemeSelector from './ThemeSelector';
import s from './room/room.module.css';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';
import { title, words } from './worlds/fonts';

interface GameHeaderProps {
  roomId: string;
  currentTheme: MapTheme;
  onSelectTheme: (theme: MapTheme) => void;
  /** Back to the landing page, keeping this player in the room. */
  onGoHome: () => void;
  /** Leaves the room properly so the others are not left waiting on a ghost. */
  onLeaveGame: () => void;
  /** Opens the room menu, on screens too small for the sidebars. */
  onOpenMenu: () => void;
  /** Marks the menu when this player is holding items they could use. */
  menuBadge?: boolean;
  showThemeSelector?: boolean;
  /** Opens the rules of the game being played, or the whole walkthrough between games. */
  onOpenGuide?: () => void;
}

export default function GameHeader({
  roomId,
  currentTheme,
  onSelectTheme,
  onGoHome,
  onLeaveGame,
  onOpenMenu,
  menuBadge = false,
  showThemeSelector = true,
  onOpenGuide,
}: GameHeaderProps) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(() => speechEngine.getIsMicMuted());

  React.useEffect(() => {
    const unsub = micStream.onMuteChange((muted) => {
      setIsMicMuted(muted);
    });
    return unsub;
  }, []);

  const toggleSound = () => {
    const muted = audioSFX.toggleMute();
    setIsAudioMuted(muted);
  };

  const toggleMic = () => {
    const muted = speechEngine.toggleMicMute();
    setIsMicMuted(muted);
  };

  const shareToWhatsApp = () => {
    if (typeof window === 'undefined') return;
    audioSFX.playStreetVendorBell();
    const url = `${window.location.origin}/game/${roomId}`;
    const text = `🔥 Come and play Voice Party with me. I bet I win! Room ${roomId}\nTap to join: ${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <header className={`${ui.kit} ${s.top} ${words.className}`}>
      <button type="button" onClick={onGoHome} title="Back to home" className={s.home}>
        <span>
          <Home className="h-5 w-5" />
        </span>
        <span>
          <b>Voice Party</b>
          <small>{roomId}</small>
        </span>
      </button>

      {/* The mic is always in reach: the one switch nobody should have to hunt for. */}
      <button
        type="button"
        onClick={toggleMic}
        aria-pressed={!isMicMuted}
        data-off={isMicMuted}
        className={`${ui.round} ${s.tool}`}
        title={isMicMuted ? 'Turn your mic on' : 'Mute your mic'}
        aria-label={isMicMuted ? 'Your mic is muted. Turn it on' : 'Mute your mic'}
      >
        {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
      </button>
      <button
        type="button"
        onClick={toggleSound}
        data-off={isAudioMuted}
        className={`${ui.round} ${s.tool} ${s.wide}`}
        title={isAudioMuted ? 'Turn the sound on' : 'Mute the sound'}
        aria-label={isAudioMuted ? 'Turn the sound on' : 'Mute the sound'}
      >
        {isAudioMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
      {/* The whole-game walkthrough, from anywhere: the one thing a lost player
          needs is a way back to the instructions. */}
      {onOpenGuide && (
        <button type="button" onClick={onOpenGuide} className={`${ui.round} ${s.tool}`} title="How it works" aria-label="How it works">
          <HelpCircle className="h-5 w-5" />
        </button>
      )}
      {showThemeSelector && <ThemeSelector currentTheme={currentTheme} onSelectTheme={onSelectTheme} />}
      <button type="button" onClick={shareToWhatsApp} data-words className={`${ui.soft} ${s.wide}`} style={{ background: '#fff', color: '#10131f' }} aria-label="Invite friends on WhatsApp">
        <Send className="h-4 w-4" /> Invite
      </button>
      <button type="button" onClick={() => setConfirmLeave(true)} data-words className={`${ui.soft} ${s.wide}`}>
        <LogOut className="h-4 w-4" /> Leave
      </button>

      {/* Players, feed, items and the rest. One menu for every screen below
          desktop, where the sidebars that show them do not render. */}
      <button
        type="button"
        onClick={onOpenMenu}
        data-dot={menuBadge}
        className={`${ui.round} ${s.tool} ${s.narrow}`}
        title="Menu"
        aria-label={menuBadge ? 'Open menu, you have items' : 'Open menu'}
      >
        <MoreVertical className="h-5 w-5" />
      </button>

      {/* Leaving drops you out of the turn order, so make it deliberate. */}
      {confirmLeave && (
        <Sheet
          title="Leave this game?"
          sub="You drop out of the game and the others carry on without you."
          onClose={() => setConfirmLeave(false)}
          layer={70}
          foot={
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => setConfirmLeave(false)} className={ui.soft} style={{ minHeight: 56, borderRadius: 28 }}>
                Stay
              </button>
              <button type="button" onClick={onLeaveGame} data-tone="stop" className={`${ui.go} ${title.className}`}>
                Leave
              </button>
            </div>
          }
        />
      )}
    </header>
  );
}
