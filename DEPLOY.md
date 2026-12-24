# Deploying

## Screen budget during a round

A phone screen is the constraint, not the desktop layout. During an attempt the
main column must stay at roughly one screen, so anything not usable *in that
moment* is collapsed:

- `SocialVoicePanel` renders a one-line meter for the performer. Every control
  in it is `disabled={isPerformer}` — showing the full panel put ~500px of dead
  UI under the thing they are trying to do.
- `VoiceCallBar` takes `compact` during an attempt. Nobody joins or leaves a
  call mid-round.
- The board is behind `BoardPeek`, collapsed by default outside `roadmap_turn`.
  It is ~600px and nobody looks at the map while somebody is speaking.

Before adding anything to a live phase, measure it at 375px wide. The layout was
1.9 screens before this pass.

## Teams

Optional, off by default. Everyone still performs solo — the energy comes from
one person on the mic with the room watching, and splitting that in half would
waste it. What teams change is who you perform *for*:

- Points feed a shared crew total; the finish line is won by a crew, with the
  player who crossed it credited.
- `alternateByTeam` weaves the roll order so the sides swap instead of one crew
  rolling three times in a row.
- **Judging crosses the divide** — teammates would wave each other through, so
  only the opposing crew can pass/fail you. Reactions stay open to everyone;
  cheering your own crew on is the point of having one.
- Late joiners land on the smaller crew.

`MAX_PLAYERS` is 6. The voice call is a full mesh, so that is 15 peer
connections — about the ceiling for mobile. Going higher needs an SFU, not a
bigger constant.

## Presence

Every client heartbeats every 8s; the server drops a player after 25s of
silence (`PRESENCE_TIMEOUT_MS`) and calls `unstickPhase`, which skips their
mini-game turn, stops waiting for their shop confirmation, or removes them from
the roll order. `pagehide` also fires a `sendBeacon` so a deliberate close is
noticed immediately. Without this a closed tab is indistinguishable from a slow
player and the round hangs forever. If the host drops, the badge is handed to
the first remaining player.

## The turn loop

The board is the main game; the voice rounds are the qualifying mini-games that
feed it. The loop is **round-based**, not per-player:

1. **Mini-game, one player at a time** — every player takes a turn (Voice Arena
   or PitchBird), each followed by a roast intermission. Results accumulate in
   `roundResults`.
2. **Buff shop, everyone together** — all players buy simultaneously and press
   done; the board opens when the last one is ready (`shopReady`).
3. **Board, best mini-game score rolls first** — `rollOrder` is sorted by that
   round's performance, so winning the mini-game buys you first move as well as
   the most steps.
4. When the roll order is exhausted, `startNextRound` wipes round state and
   returns to step 1.

The dice is a reveal of what the mini-game earned, never a random roll.

Score → steps lives in `performanceToSteps` in `src/lib/gameRules.ts`. The two
mini-games score on different scales (`MINIGAME_MAX_SCORE`), so both are
normalised to 0..1 before mapping. Adjust those two together if you retune
either game — and note the server derives which mini-game was played from room
state, never from the client, so a PitchBird score cannot be graded on the voice
scale.


## Room state lives in Firestore

Rooms and the event feed are backed by Firestore (`src/lib/server/roomServer.ts`,
via `adminDb` from `src/lib/firebase/server.ts`). `writeRoom` uses a
transaction keyed on a `rev` counter, so two overlapping requests can't
silently clobber each other — the loser gets a `RoomConflictError` and the
route replays the action against fresh state.

Private per-room data (trivia answers, player auth tokens, hidden mines) lives
in a `rooms/{id}/private` subcollection that `firestore.rules` denies browsers
any access to — see that file.

## Voice call state lives in Redis

WebRTC signalling mailboxes, the list of who is on the call, and the current
Guess the Voice recording are shared through Redis
(`src/lib/server/callState.ts`, over Upstash's REST API). Vercel runs many
server instances, and two players can reach different ones: kept in process
memory, one player's call offer is never seen by the other and voice silently
fails to connect.

- **Setup.** Connect an Upstash Redis database to the project (Vercel → Storage).
  That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`. The
  `UPSTASH_REDIS_REST_URL` / `_TOKEN` names work too, and so do the live
  project's own: `SOCIAL_GAME_STORAGE_REDIS_KV_REST_API_URL` / `_TOKEN`, which
  are tried first.
- **Without it** the app uses process memory: right for local development, wrong
  for more than one instance. On Vercel it logs a `[call-state]` error.
- **Check it** at `/api/health`: `voiceRelay` should read `"store": "redis"`,
  `"reachable": true`.
- **If Redis fails** the game carries on. The signal route answers 503, and the
  voice bar tells players the call cannot reach the server until it recovers.

### Command budget

A poll costs 3 commands. Players poll every second while connecting and every
4 seconds once everybody is connected (`src/lib/voicePoll.ts`).

| 6-player call | Commands |
| --- | --- |
| Setting up all 15 connections | a few hundred, once |
| Each hour, connected | about 16,200 |
| 500,000 a month (Upstash free tier) | about 30 hours of calls |

Polling every second throughout would be about 64,800 an hour, or under 8 hours a
month. `SETTLED_POLL_MS` is the number to change, but keep it well below
`PRESENCE_WINDOW_MS` or players flicker off the call. Upstash bills each call
inside a Lua script as well, so a script would not lower the count.

### Required env vars

They do not all travel the same way, and mixing the two up is how a deploy ends
up half-working.

**Build-time, public.** The seven `NEXT_PUBLIC_FIREBASE_*` values and
`NEXT_PUBLIC_RECAPTCHA_SITE_KEY` are compiled
into the client bundle by `next build`, so they must be present *as the image is
built* — build args, via `cloudbuild.yaml`. They cannot be added afterwards, and
they are not secrets: they ship to every browser, and `firestore.rules` is what
actually guards the data.

**Runtime, secret.** `GEMINI_API_KEY`, `XAI_API_KEY` (optional — the Grok
voice for the Roast Room, see `.env.local.example`), `ADMIN_DASHBOARD_TOKEN`,
`FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`, the Cloudflare TURN pair and
the Twilio pair are read by the server per request. They live on the Cloud Run
service, set once and left alone — `cloudbuild.yaml` uses `--update-env-vars`,
which merges, so a deploy does not disturb them.

No `.env` file of any kind reaches the image: `.dockerignore` excludes `.env`
and `.env.*` deliberately. `.env.production` used to be copied in, which baked a
live `GEMINI_API_KEY` into every layer — anyone who could pull the image had the
key, and deleting the file later would not remove it from earlier layers. So
`.env.production` is a local file for local production builds. To deploy from
the values in it, point the script at it (`-EnvFile .env.production`); its
secrets still have to be set on the service separately:

```bash
gcloud run services update voice-party-roadmap-game --region us-central1 \
  --update-env-vars GEMINI_API_KEY=...
```

`FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` are optional on Cloud Run.
With no private key set, `src/lib/firebase/server.ts` initialises the Admin SDK
against Application Default Credentials, which on Cloud Run is the service's own
account — it needs `roles/datastore.user`. That is usually the better choice: no
PEM key in an environment variable, and nothing to rotate by hand.


Firebase Admin needs a service account (`NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
`FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` — see the credential handling
in `src/lib/firebase/server.ts` for exact formatting pitfalls), plus the
client-side `NEXT_PUBLIC_FIREBASE_*` config values for the Firebase Web SDK.
Both sets must be present in whatever's deploying this — Vercel project
settings, or `--set-env-vars` / Secret Manager on Cloud Run.

`ADMIN_DASHBOARD_TOKEN` gates `/admin`, the analytics dashboard over the match
and session archives. Optional: leave it unset and the dashboard reports itself
as not configured and serves no data. It must be at least 16 characters — the
route refuses a shorter one rather than pretending to be locked. Generate one
with `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.

Because it is a single shared secret, everyone who has it is the same
principal: there is no per-person audit trail, and revoking one person means
rotating it for everyone. That is a deliberate trade — the game's only identity
is anonymous Firebase auth, which cannot express "this person is staff" (an
anonymous uid dies with its browser's site data). The upgrade path when it
matters is real Google sign-in plus a uid allowlist, behind the same
`isAdminRequest` seam in `src/lib/server/adminAuth.ts`.

### Vercel

Zero-config Next.js import works as-is. Add the Firebase env vars above (plus
`GEMINI_API_KEY` for the AI Game Master, and `CLOUDFLARE_TURN_API_TOKEN` /
`CLOUDFLARE_TURN_KEY_ID` if TURN relay is enabled — see **Voice chat and
TURN** below, and `ADMIN_DASHBOARD_TOKEN` for the `/admin` dashboard) under
Project → Settings → Environment Variables, then deploy.

### Cloud Run

```bash
./scripts/deploy-cloudrun.sh --check   # validate, deploy nothing
./scripts/deploy-cloudrun.sh           # deploy
```

On Windows, in PowerShell:

```powershell
.\scripts\deploy-cloudrun.ps1 -Check   # validate, deploy nothing
.\scripts\deploy-cloudrun.ps1          # deploy
```

That reads the seven Firebase values from `.env.local`, refuses to run if any
are missing, shows the branch, commit, project and account, and asks before
deploying. It is the same command as below with the substitutions filled in
from the file rather than by hand.

The underlying invocation, if you would rather run it yourself — deploy through
`cloudbuild.yaml`, not `gcloud run deploy --source .`:

```bash
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_GIT_SHA=$(git rev-parse --short HEAD),\
_FIREBASE_API_KEY=...,\
_FIREBASE_AUTH_DOMAIN=...,\
_FIREBASE_PROJECT_ID=...,\
_FIREBASE_STORAGE_BUCKET=...,\
_FIREBASE_MESSAGING_SENDER_ID=...,\
_FIREBASE_APP_ID=...,\
_FIREBASE_MEASUREMENT_ID=...
```

Two things about that, both of which produce a deploy that looks fine and is
not.

`--source .` cannot pass `--build-arg`, and this image needs seven of them.
Next.js inlines `NEXT_PUBLIC_*` into the client bundle **at build time**, so
they cannot be supplied later as runtime env vars. A `--source .` build
produces a bundle with an empty Firebase config: the app serves, renders, and
never reaches Firestore.

`--min-instances=1 --max-instances=1` in `cloudbuild.yaml` is needed only while
the Cloud Run service has no Redis credentials, because voice call state then
falls back to that one container's memory. Set `KV_REST_API_URL` and
`KV_REST_API_TOKEN` on the service (see "Voice call state lives in Redis")
before raising the limit.

`GEMINI_API_KEY`, `ADMIN_DASHBOARD_TOKEN` and the Cloudflare TURN credentials
are real secrets and stay runtime env vars on the service — never build args,
which would bake them into an image layer.

### App Check

The paid routes (`/api/stt-token`, `/api/ai-tts`, `/api/ai-master`, `/api/ice`)
check a Firebase App Check token as well as the room token, so a script that
lifts a room token out of devtools still cannot call them.

- `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` is the reCAPTCHA Enterprise site key
  registered for the web app in Firebase console → App Check. It is public and a
  build arg like the Firebase config. It works only on the domains listed on the
  key in Google Cloud → Security → reCAPTCHA, so add every domain players use.
- `APP_CHECK_MODE` is a runtime env var: `monitor` (the default) serves requests
  without a valid token and logs `[app-check] … missing|invalid token`;
  `enforce` refuses them with 401; `off` skips the check.

Roll out in that order. Deploy in monitor mode, watch the logs and the App Check
metrics for a day or two, and only then switch the service over:

```bash
gcloud run services update voice-party-roadmap-game --region us-central1 \
  --update-env-vars APP_CHECK_MODE=enforce
```

Enforcing on the day it ships locks out every tab opened before the deploy.
The same goes for the **Enforce** buttons in Firebase console → App Check → APIs
(Firestore, Authentication): wait for the metrics there to show nearly all
requests verified.

Local development cannot pass reCAPTCHA (`localhost` is not on the key). Register
a debug token in Firebase console → App Check → Apps → ⋮ → Manage debug tokens
and put it in `NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN` in `.env.local`; production
builds ignore it.

## Voice chat and TURN

Group voice is WebRTC in a full mesh, signalled over `/api/room/[roomId]/signal`.
It uses Google's public STUN servers, which cover most home and office networks.

Players behind symmetric NAT — common on mobile carrier networks — cannot connect
peer-to-peer with STUN alone and need a TURN relay. When that happens the voice
bar shows "A peer could not connect directly." To fix it, add a TURN server to
`ICE_SERVERS` in `src/lib/voiceChat.ts`:

```ts
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302'] },
  { urls: 'turn:YOUR_TURN_HOST:3478', username: '…', credential: '…' },
];
```

TURN relays media, so it costs bandwidth. Managed options (Twilio, Metered,
Cloudflare Calls) have free tiers that comfortably cover a party game.

## Karaoke (solfège)

`src/lib/solfege.ts` holds the theory and scoring; `SolfegeGame.tsx` runs the
rounds. Uses no speech recognition at all — there is nothing to transcribe, only
a frequency to measure — which is why it scores accurately where the Voice Arena
cannot.

Three rules that must not be broken:

1. **Relative, never absolute.** The tonic is played, then an interval is asked
   for. Naming an absolute pitch would require perfect pitch and fail everyone.
2. **The tonic is picked from the player's measured range** (`getRange()`), so a
   bass and a soprano are set the same task rather than one impossible one.
3. **Octave errors are forgiven** — `centsError` folds the ratio into one octave.
   Singing the right note an octave down is musically correct, and the detector
   itself occasionally reports the wrong octave.

**The target note is played, not just the tonic.** Playing only the key turned
each round into an ear-training exam — work out where So sits above Do, then
produce it. That is a musician's task. Hearing the note makes it imitation.

**The instruction is the interface, not the meter.** A tuning needle is a
musician's tool; the player needs "GO HIGHER" in words, large. The meter runs
vertically (pitch is up and down, not left and right) over ±300 cents, and the
displayed marker is smoothed separately from the scored samples — scoring wants
the raw signal, the eye needs something that does not vibrate.

Scored in cents (a semitone is 100), on sustain rather than instant hit: what
counts is the share of the hold window spent on pitch, after a `GRACE_SECONDS`
lead-in that is not graded because nobody lands on a note instantly. `playReferenceTone`
deliberately ignores the SFX mute — it is the question being asked, not a sound
effect, and muting party noise must not silently make the game impossible.

**This is the karaoke engine.** A song is a pitch contour over time; a solfège
round is that contour with one point. Adding real melodies means feeding these
same functions a sequence of targets, not writing new scoring.

## PitchBird flight model

Pitch commands **position**, not acceleration. `usePitchDetection` maps the
player's calibrated vocal range to a `lift` value of 0..1; `PitchBirdCanvas`
turns that into a target height and pulls the bird toward it with a damped
spring (`SPRING` / `DAMPING`).

Do not reintroduce gravity plus a lift force. That makes the player steer
acceleration — a double integrator — so holding a steady note produces constant
net force and flies you into the ceiling instead of hovering. Only two heights
are reachable that way: floor and ceiling.

The pitch signal is stabilised in three stages, and the order matters:

1. **Octave correction** against the running median. Autocorrelation regularly
   reports half or double the true frequency.
2. **Median filter** (`MEDIAN_WINDOW`) to reject outliers outright. Smoothing
   before this step would blend bad readings in permanently.
3. **EMA** (`SMOOTH_FACTOR`) for the final glide.

Unvoiced frames hold the last note for `UNVOICED_HOLD_MS` so a breath does not
drop the player out of the sky.

**Tuning speed:** `MAX_VY` is the effective control, not `SPRING`. Velocity is
clamped for almost the whole of a full-band traversal, so the spring rarely gets
to act. Lower `MAX_VY` to slow the bird; changing `SPRING` alone does very
little.

**Gate geometry:** gates are built from the safe zone outward — pick the lift
window the player must hold, then derive the walls — never by placing walls in
raw canvas coordinates. Doing the latter previously produced a "RAISE VOICE"
gate whose safe zone excluded the top of the player's range, and made the
highest note fatal on every gate type. Any new gate type must leave a reachable
window inside `[TOP_MARGIN + PLAYER_RADIUS, CANVAS_H - BOTTOM_MARGIN -
PLAYER_RADIUS]`, and no narrower than roughly 60px to absorb the spring's
overshoot.

## Regenerating avatar art

The square portrait crops (`public/avatars/<id>_face.jpg`) are generated from the
character art (`public/avatars/<id>.jpg`):

```bash
pwsh ./scripts/crop-avatar-faces.ps1
```

Pass a directory to preview the crops before overwriting:

```bash
pwsh ./scripts/crop-avatar-faces.ps1 ./preview
```

Crop framing per character is the `cx` / `cy` / `side` table at the top of that
script. Adjust it if the art is ever replaced.
