import { audioSFX } from './audioFeedback';
import type { BoardEventKind } from './types';

/** What it sounds like when the board, or a powerup, does something to somebody. */
export const playBoardEvent = (kind: BoardEventKind) => {
  switch (kind) {
    case 'finish':
      return audioSFX.playChoiSuccess();
    case 'asteroid':
    case 'bomb':
    case 'rewind':
      return audioSFX.playWhaalaFailure();
    case 'dare':
    case 'duel':
      return audioSFX.playNollywoodBrass();
    default:
      return audioSFX.playPowerUpZap();
  }
};
