/** Shares the link that lets anybody watch a room, however this phone shares things. */
export async function shareWatchLink(roomId: string): Promise<void> {
  const url = `${window.location.origin}/watch/${roomId}`;
  const text = 'Watch our Voice Party game live:';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Voice Party', text, url });
      return;
    } catch (error) {
      // They closed the share sheet, which is an answer.
      if ((error as Error)?.name === 'AbortError') return;
    }
  }
  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank');
}
