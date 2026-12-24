import { describe, expect, it } from 'vitest';
import { insideAnotherApp, signInProblem } from './googleSignIn';

describe('Google sign-in', () => {
  it('knows when the page is inside another app, and leaves real browsers alone', () => {
    const android = 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    expect([android, iphone].map(insideAnotherApp)).toEqual([false, false]);
    expect(insideAnotherApp(`${iphone} Instagram 350.0.0`)).toBe(true);
    expect(insideAnotherApp('Mozilla/5.0 (Linux; Android 14; SM-A155F; wv) AppleWebKit/537.36')).toBe(true);
    expect(insideAnotherApp(`${android} [FB_IAB/FB4A;FBAV/490.0]`)).toBe(true);
  });

  it('says nothing when the player closed the window, and something when it failed', () => {
    expect(signInProblem('auth/popup-closed-by-user')).toBeNull();
    expect(signInProblem('auth/popup-blocked')).toMatch(/pop-ups/);
    expect(signInProblem('auth/operation-not-allowed')).toMatch(/not switched on/);
    expect(signInProblem('something/new')).toMatch(/try again/);
  });
});
