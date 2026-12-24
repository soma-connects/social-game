/** The words for a Google sign-in that did not work, and nothing else. */

/**
 * Whether the page is open inside another app, such as Instagram or Facebook.
 *
 * Google refuses to sign anybody in there, with an error page the player cannot
 * get past, so it is better to say so before they try.
 */
export function insideAnotherApp(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|BytedanceWebview|\bLine\/|; wv\)/i.test(userAgent);
}

/** Null means the player closed the window themselves, which needs no message. */
export function signInProblem(code: string): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.';
    case 'auth/network-request-failed':
      return 'Could not reach Google. Check your connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not switched on yet. Please try again later.';
    case 'auth/user-disabled':
      return 'This account has been blocked from tournaments.';
    case 'auth/web-storage-unsupported':
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google sign-in does not work in this browser. Open the page in Chrome or Safari.';
    default:
      return 'Google sign-in did not work. Please try again.';
  }
}
