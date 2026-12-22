type Sentinel = { released: boolean; release: () => Promise<void> };
type WakeNavigator = { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };
type WakeDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/**
 * Stops the phone's screen going to sleep, until the returned function is called.
 *
 * A sleeping phone pauses the page: the player is dropped from the room and
 * their voice call goes quiet. In a voice game nobody touches the screen for
 * minutes, so phones do this in the middle of a match.
 *
 * The browser takes the lock away whenever the page is hidden and never gives
 * it back by itself, hence asking again on return. It can also refuse, for
 * example on low battery; the next tap tries again. Browsers without the
 * feature are left alone.
 */
export function keepScreenAwake(nav: WakeNavigator, doc: WakeDocument): () => void {
  const wakeLock = nav.wakeLock;
  if (!wakeLock) return () => {};

  let sentinel: Sentinel | null = null;
  let asking = false;
  let stopped = false;

  const ask = async () => {
    if (stopped || asking || doc.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
    asking = true;
    try {
      const granted = await wakeLock.request('screen');
      // The match may have ended while the browser was deciding.
      if (stopped) void granted.release().catch(() => {});
      else sentinel = granted;
    } catch {
      /* refused: the next tap or return to the page asks again */
    } finally {
      asking = false;
    }
  };

  const onEvent = () => void ask();
  doc.addEventListener('visibilitychange', onEvent);
  doc.addEventListener('pointerdown', onEvent);
  void ask();

  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', onEvent);
    doc.removeEventListener('pointerdown', onEvent);
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}
