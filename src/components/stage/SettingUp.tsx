import React from 'react';
import Stage, { stage, titleFont } from './Stage';
import w from './shows.module.css';

/** While a board game's own code is still on its way down. */
export default function SettingUp({ game }: { game: 'chess' | 'ludo' | 'whot' | 'words' }) {
  return (
    <Stage game={game}>
      <div className={w.gap} />
      <div className={stage.middle} role="status">
        <p className={`${stage.ask} ${titleFont.className}`}>Setting up the board</p>
      </div>
    </Stage>
  );
}
