import { useEffect, useState } from 'react';

/** 3D or flat follows the person, not the room. */
const KEY = 'voice_party_chess_board';

export type BoardStyle = '3d' | 'flat';

export function readBoardStyle(): BoardStyle {
  try {
    return localStorage.getItem(KEY) === 'flat' ? 'flat' : '3d';
  } catch {
    return '3d';
  }
}

/** Null until mounted, because storage does not exist while the server renders. */
export function useBoardStyle(): [BoardStyle | null, (style: BoardStyle) => void] {
  const [style, setStyle] = useState<BoardStyle | null>(null);
  useEffect(() => setStyle(readBoardStyle()), []);
  return [
    style,
    (next) => {
      setStyle(next);
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* private mode: the choice lasts until the page closes */
      }
    },
  ];
}
