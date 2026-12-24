/** Shares a page of ours, however this phone shares things. */
export async function shareLink(path: string, text: string): Promise<void> {
  const url = `${window.location.origin}${path}`;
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

/** Shares the link that lets anybody watch a room. */
export const shareWatchLink = (roomId: string) => shareLink(`/watch/${roomId}`, 'Watch our Voice Party game live:');
