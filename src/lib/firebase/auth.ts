import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  connectAuthEmulator,
  onAuthStateChanged,
  onIdTokenChanged,
  GoogleAuthProvider,
  linkWithPopup,
  signInWithPopup,
  signInWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import { signInProblem } from '../googleSignIn';

/**
 * Durable player identity.
 *
 * Everything the game currently calls a "player id" is disposable: it is minted
 * when somebody joins a room and dies with that room six hours later. That is
 * fine for deciding whose turn it is, and useless for anything that has to
 * outlive a session — match history, progression, and above all purchases. You
 * cannot sell somebody a powerup against an id that evaporates.
 *
 * Anonymous auth is the right starting point for a party game:
 *
 *  - No signup. People arrive from a WhatsApp link and want to play, and a
 *    registration wall at that moment costs more players than it earns.
 *  - The uid is stable for that browser across sessions and rooms.
 *  - It can be UPGRADED in place. Linking a Google account later keeps the same
 *    uid, so purchases and history survive the upgrade rather than starting
 *    over. That property is why this has to exist before money is involved —
 *    retrofitting identity onto records that were written without one means
 *    reconciling rows that have no owner.
 *
 * Requires the Anonymous provider to be switched on in the Firebase console
 * (Authentication -> Sign-in method). Until then this fails gracefully and the
 * game keeps working exactly as it does today, minus the durable identity.
 */

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function app() {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

let signInPromise: Promise<User | null> | null = null;

/**
 * Signs in anonymously, reusing the existing session when there is one.
 *
 * Collapsed onto a single promise because several parts of the app want the uid
 * at once on first load, and firing concurrent sign-ins would be wasteful.
 */
export function ensureSignedIn(): Promise<User | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (signInPromise) return signInPromise;

  signInPromise = (async () => {
    try {
      const auth = getAuth(app());

      // Local development against the Auth emulator; never in production.
      const emulatorHost = process.env.NEXT_PUBLIC_AUTH_EMULATOR_HOST;
      if (emulatorHost && process.env.NODE_ENV !== 'production') {
        try {
          connectAuthEmulator(auth, `http://${emulatorHost}`, { disableWarnings: true });
        } catch {
          /* already connected */
        }
      }

      // Firebase restores a previous anonymous session from IndexedDB, but not
      // synchronously — so wait for the first auth state before deciding
      // whether a new sign-in is needed. Skipping this creates a fresh uid on
      // every reload, which defeats the entire point.
      const existing = await new Promise<User | null>((resolve) => {
        const stop = onAuthStateChanged(auth, (user) => {
          stop();
          resolve(user);
        });
      });

      if (existing) return existing;

      const credential = await signInAnonymously(auth);
      return credential.user;
    } catch (error) {
      // Most likely the Anonymous provider is not enabled yet. The game is
      // fully playable without it; only durable identity is lost.
      console.warn(
        'Anonymous sign-in unavailable — durable player identity is off. Enable Anonymous auth in the Firebase console to turn on match history and purchases.',
        error
      );
      return null;
    }
  })();

  return signInPromise;
}

/**
 * Whoever is signed in now.
 *
 * Not the user ensureSignedIn first resolved with: signing in to Google can
 * change who that is, and the old one would keep proving the wrong identity.
 */
async function currentUser(): Promise<User | null> {
  if (!(await ensureSignedIn())) return null;
  return getAuth(app()).currentUser;
}

/** The stable uid for this browser, or null if auth is unavailable. */
export async function getUid(): Promise<string | null> {
  const user = await currentUser();
  return user?.uid ?? null;
}

/**
 * A short-lived token proving this uid to the server.
 *
 * The uid alone is not proof — a browser can claim any string. The server
 * verifies this with the Admin SDK, which is what makes it safe to attach
 * purchases and entitlements to.
 */
export async function getIdToken(): Promise<string | null> {
  const user = await currentUser();
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

// ─── Google, for tournaments ────────────────────────────────────────────────

export type Account = { kind: 'guest' } | { kind: 'google'; uid: string; name: string | null; email: string | null };

function describe(user: User | null): Account {
  const google = user?.providerData.find((p) => p.providerId === GoogleAuthProvider.PROVIDER_ID);
  if (!user || !google) return { kind: 'guest' };
  return { kind: 'google', uid: user.uid, name: google.displayName, email: google.email };
}

/** Reports who is signed in, now and whenever that changes. */
export function watchAccount(tell: (account: Account) => void): () => void {
  let stop: (() => void) | null = null;
  let stopped = false;
  void ensureSignedIn().then((user) => {
    if (stopped) return;
    if (!user) return tell({ kind: 'guest' });
    // Token changes, not sign-in changes: a guest who links Google is still the
    // same user, so Firebase does not count it as signing in.
    stop = onIdTokenChanged(getAuth(app()), (now) => tell(describe(now)));
  });
  return () => {
    stopped = true;
    stop?.();
  };
}

/**
 * Signs in with Google, keeping this browser's guest identity where possible.
 *
 * Must be called straight from a tap, once ensureSignedIn has settled: anything
 * awaited before the window opens makes phones block it as a pop-up.
 *
 * @returns what went wrong, in words for the player, or null
 */
export async function signInWithGoogle(): Promise<string | null> {
  const auth = getAuth(app());
  const provider = new GoogleAuthProvider();
  // People share phones, so always ask which account.
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    if (auth.currentUser?.isAnonymous) await linkWithPopup(auth.currentUser, provider);
    else await signInWithPopup(auth, provider);
  } catch (error: any) {
    // This Google account already played on another phone. That identity is the
    // one tournaments know, so switch to it instead of making a second.
    const known = ['auth/credential-already-in-use', 'auth/email-already-in-use'].includes(error?.code);
    const credential = known ? GoogleAuthProvider.credentialFromError(error) : null;
    if (!credential) {
      console.warn('[auth] Google sign-in failed:', error?.code ?? error);
      return signInProblem(String(error?.code));
    }
    try {
      await signInWithCredential(auth, credential);
    } catch (again: any) {
      return signInProblem(String(again?.code));
    }
  }
  // The token in hand was issued before Google was linked and does not mention it.
  await auth.currentUser?.getIdToken(true).catch(() => null);
  return null;
}

/** Signs out of Google and goes back to being a guest. */
export async function signOutOfGoogle(): Promise<void> {
  await signOut(getAuth(app()));
  signInPromise = null;
  await ensureSignedIn();
}
