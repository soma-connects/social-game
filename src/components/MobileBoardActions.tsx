'use client';

import React, { useState } from 'react';
import {
  Bomb,
  Flag,
  HelpCircle,
  Home,
  LogOut,
  Mic,
  MicOff,
  Music,
  PhoneOff,
  ScrollText,
  Share2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MapTheme } from '@/lib/types';
import { SHOP_ITEMS } from '@/lib/gameRules';
import { voiceChat } from '@/lib/voiceChat';
import { toggleMusic, useMusicMuted } from '@/lib/musicPreference';
import { useVoiceState } from '@/lib/voiceCallActions';
import PowerupCard from './PowerupCard';
import ThemeSelector from './ThemeSelector';
import s from './room/room.module.css';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';
import { title } from './worlds/fonts';

type ConfirmAction = 'leave' | 'end' | null;

interface MobileBoardActionsProps {
  open: boolean;
  roomId: string;
  currentTheme: MapTheme;
  showThemeSelector: boolean;
  showInventory: boolean;
  inventory: string[];
  isMyTurn: boolean;
  canEndMatch: boolean;
  micMuted: boolean;
  soundMuted: boolean;
  onClose: () => void;
  onSelectTheme: (theme: MapTheme) => void;
  onOpenRoster: () => void;
  onOpenFeed: () => void;
  onUsePowerup: (powerupId: string) => void;
  onOpenTrapPicker: () => void;
  onToggleMic: () => void;
  onToggleSound: () => void;
  onGoHome: () => void;
  onLeave: () => void;
  onEndMatch: () => void;
  /** Opens the "How it works" walkthrough. */
  onOpenGuide?: () => void;
}

/** Everything about the room that is not the game itself. */
export default function MobileBoardActions({
  open,
  roomId,
  currentTheme,
  showThemeSelector,
  showInventory,
  inventory,
  isMyTurn,
  canEndMatch,
  micMuted,
  soundMuted,
  onClose,
  onSelectTheme,
  onOpenRoster,
  onOpenFeed,
  onUsePowerup,
  onOpenTrapPicker,
  onToggleMic,
  onToggleSound,
  onGoHome,
  onLeave,
  onEndMatch,
  onOpenGuide,
}: MobileBoardActionsProps) {
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const musicMuted = useMusicMuted();
  const onCall = useVoiceState().status === 'live';

  if (!open) return null;

  const confirmCopy = confirmAction === 'end'
    ? {
        title: 'End this match?',
        detail: 'Everyone goes back to the lobby and this match is not saved.',
        confirm: 'End match',
        run: onEndMatch,
      }
    : confirmAction === 'leave'
      ? {
          title: 'Leave this room?',
          detail: 'You drop out of the game and the others carry on without you.',
          confirm: 'Leave',
          run: onLeave,
        }
      : null;

  const openPanel = (callback: () => void) => {
    onClose();
    callback();
  };

  const ownedPowerups = SHOP_ITEMS.map((item) => ({
    item,
    count: inventory.filter((id) => id === item.id).length,
  })).filter(({ count }) => count > 0);

  const usageHint = (itemId: string, target: (typeof SHOP_ITEMS)[number]['target']) => {
    if (itemId === 'mine') return 'Tap to plant it four spaces ahead';
    if (target === 'opponent') return 'Tap, then choose a rival';
    if (target === 'leader') return 'Tap to target the player in first place';
    return 'Tap to activate on yourself';
  };

  const shareRoom = () => {
    const url = `${window.location.origin}/game/${roomId}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(`Join my Voice Party room ${roomId}: ${url}`)}`, '_blank');
  };

  if (confirmCopy) {
    return (
      <Sheet
        key="confirm"
        title={confirmCopy.title}
        sub={confirmCopy.detail}
        onClose={onClose}
        layer={70}
        foot={
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => setConfirmAction(null)} className={ui.soft} style={{ minHeight: 56, borderRadius: 28 }}>
              Cancel
            </button>
            <button
              type="button"
              data-tone="stop"
              onClick={() => {
                const run = confirmCopy.run;
                onClose();
                run();
              }}
              className={`${ui.go} ${title.className}`}
            >
              {confirmCopy.confirm}
            </button>
          </div>
        }
      />
    );
  }

  return (
    <Sheet key="menu" title="Menu" sub={`Room ${roomId}`} onClose={onClose} layer={70} side>
      {showInventory && (
        <section className={s.bag}>
          <h3>Your power-ups</h3>
          <p>
            {ownedPowerups.length === 0
              ? 'You have none yet. Buy one in the shop between rounds.'
              : isMyTurn
                ? 'It is your turn. Tap one to use it.'
                : 'You can use them on your turn.'}
          </p>
          {ownedPowerups.length > 0 && (
            <div className={s.items}>
              {ownedPowerups.map(({ item, count }) => (
                <PowerupCard
                  key={item.id}
                  powerup={{ id: item.id, name: item.name, icon: item.icon, description: item.description, count }}
                  hint={isMyTurn ? usageHint(item.id, item.target) : undefined}
                  disabled={!isMyTurn}
                  onUse={() => openPanel(() => onUsePowerup(item.id))}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <div className={s.switches}>
        <Switch on={!micMuted} icon={micMuted ? <MicOff /> : <Mic />} label="Mic" action={micMuted ? 'Unmute mic' : 'Mute mic'} onClick={onToggleMic} />
        <Switch on={!soundMuted} icon={soundMuted ? <VolumeX /> : <Volume2 />} label="Sound" action={soundMuted ? 'Unmute sound' : 'Mute sound'} onClick={onToggleSound} />
        <Switch on={!musicMuted} icon={<Music />} label="Music" action={musicMuted ? 'Turn music on' : 'Turn music off'} onClick={toggleMusic} />
        {onCall && (
          <button type="button" data-tone="stop" onClick={() => openPanel(() => voiceChat.leave())}>
            <i>
              <PhoneOff className="h-6 w-6" />
            </i>
            Leave call
          </button>
        )}
      </div>

      <div className={s.menu}>
        <button type="button" onClick={() => openPanel(onOpenRoster)}>
          <Users />
          <span>Players</span>
        </button>
        <button type="button" onClick={() => openPanel(onOpenFeed)}>
          <ScrollText />
          <span>What happened</span>
        </button>
        {showInventory && (
          <button type="button" onClick={() => openPanel(onOpenTrapPicker)}>
            <Bomb />
            <span>Set a trap word</span>
          </button>
        )}
        {showThemeSelector && <ThemeSelector currentTheme={currentTheme} onSelectTheme={onSelectTheme} inMenu />}
        <button type="button" onClick={shareRoom}>
          <Share2 />
          <span>Share on WhatsApp</span>
        </button>
        {onOpenGuide && (
          <button type="button" onClick={() => openPanel(onOpenGuide)}>
            <HelpCircle />
            <span>How it works</span>
          </button>
        )}
        <button type="button" onClick={() => openPanel(onGoHome)}>
          <Home />
          <span>Back to home</span>
        </button>
        {canEndMatch && (
          <button type="button" data-tone="stop" onClick={() => setConfirmAction('end')}>
            <Flag />
            <span>End match</span>
          </button>
        )}
        <button type="button" data-tone="stop" onClick={() => setConfirmAction('leave')}>
          <LogOut />
          <span>Leave room</span>
        </button>
      </div>
    </Sheet>
  );
}

/** On is lit, off is not, and the words underneath never move. */
function Switch({ on, icon, label, action, onClick }: { on: boolean; icon: React.ReactNode; label: string; action: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} title={action} onClick={onClick}>
      <i className="[&>svg]:h-6 [&>svg]:w-6">{icon}</i>
      {label} {on ? 'on' : 'off'}
    </button>
  );
}
