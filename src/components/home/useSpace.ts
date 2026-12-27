import { useEffect, useRef, useState } from 'react';

/** Where the arcade stands: under the header and above the words, however tall those are. */
export function useSpace() {
  const front = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const info = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ top: 66, floor: 0 });
  useEffect(() => {
    // On a short phone the names under the faces need the room above the headline.
    const measure = () => setSpace({ top: header.current?.offsetHeight ?? 66, floor: (info.current?.offsetTop ?? 0) - (window.innerHeight < 700 ? 18 : 0) });
    const watcher = new ResizeObserver(measure);
    for (const part of [front.current, header.current, info.current]) if (part) watcher.observe(part);
    measure();
    return () => watcher.disconnect();
  }, []);

  // The arcade hides the starry page background, which would go on being drawn underneath.
  useEffect(() => {
    (window as any).pauseStarfield = true;
    return () => {
      (window as any).pauseStarfield = false;
    };
  }, []);
  return { front, header, info, space };
}
