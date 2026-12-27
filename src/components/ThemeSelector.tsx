'use client';

import React, { useState } from 'react';
import { Palette } from 'lucide-react';
import { MapTheme } from '@/lib/types';
import { THEMES } from '@/lib/themeConfig';
import { themeArt } from '@/lib/gameIcons';
import GameIcon from './GameIcon';
import { audioSFX } from '@/lib/audioFeedback';
import s from './room/room.module.css';
import Sheet from './ui/Sheet';
import ui from './ui/ui.module.css';

interface ThemeSelectorProps {
  currentTheme: MapTheme;
  onSelectTheme: (theme: MapTheme) => void;
  /** A line in the menu rather than a button in the top bar. */
  inMenu?: boolean;
}

export default function ThemeSelector({ currentTheme, onSelectTheme, inMenu = false }: ThemeSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleSelect = (themeId: MapTheme) => {
    audioSFX.playChoiSuccess();
    onSelectTheme(themeId);
    setIsOpen(false);
  };

  return (
    <>
      {inMenu ? (
        <button type="button" onClick={() => setIsOpen(true)}>
          <Palette />
          <span>Board theme</span>
          <small>{THEMES[currentTheme].name}</small>
        </button>
      ) : (
        <button type="button" onClick={() => setIsOpen(true)} title={`Board theme: ${THEMES[currentTheme].name}`} aria-label="Change the board theme" className={`${ui.round} ${s.wide}`}>
          <GameIcon src={themeArt(currentTheme)} emoji={THEMES[currentTheme].icon} className="h-9 w-9 text-xl" />
        </button>
      )}

      {isOpen && (
        <Sheet title="Board theme" sub="Changes the board for everyone." onClose={() => setIsOpen(false)} layer={80}>
          <div className={s.boards}>
            {Object.values(THEMES).map((theme) => (
              <button key={theme.id} type="button" onClick={() => handleSelect(theme.id)} aria-pressed={theme.id === currentTheme}>
                <span data-art>
                  <GameIcon src={themeArt(theme.id)} emoji={theme.icon} className="h-full w-full" />
                </span>
                {theme.name}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
