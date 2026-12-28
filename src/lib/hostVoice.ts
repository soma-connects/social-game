import type { HostBeing } from './hostBeing';

/**
 * What the AI Master's voice goes through on its way to the speaker.
 *
 * The voice service gives us a person in a quiet studio. The showman gets a
 * little weight, so that he carries over a room full of friends. His dark side
 * is slowed down, which also makes him deeper and larger, and then speaks from
 * inside something enormous: thickened, a little rough, and with a long echo.
 */

/** How fast the recording is played. Slower is also deeper: 0.8 is almost four semitones down. */
export const SPEED: Record<HostBeing, number> = { showman: 0.97, overlord: 0.82 };

/** How the browser's own voice comes closest, when it has to stand in. */
export const STAND_IN: Record<HostBeing, { rate: number; pitch: number }> = {
  showman: { rate: 1, pitch: 0.85 },
  overlord: { rate: 0.78, pitch: 0.1 },
};

/** The echo of a very large, dark place. */
function echo(ctx: BaseAudioContext, seconds: number, dullness: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), out = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let side = 0; side < 2; side += 1) {
    const data = out.getChannelData(side);
    let last = 0;
    for (let i = 0; i < n; i += 1) {
      const k = i / n;
      // Every bounce loses some of its brightness.
      last += (Math.random() * 2 - 1 - last) * (1 - dullness * (0.55 + 0.45 * k));
      data[i] = last * (1 - k) ** 3.2 * Math.min(1, i / (ctx.sampleRate * 0.012));
    }
  }
  return out;
}

/** A soft limit that adds overtones, which is what makes a low voice audible on a phone's small speaker. */
function grit(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i += 1) curve[i] = Math.tanh(((i / 512) - 1) * amount) / Math.tanh(amount);
  return curve;
}

/** Builds the way through for one of them, and gives back where the voice goes in. */
export function voiceRoom(ctx: AudioContext, being: HostBeing): AudioNode {
  const into = ctx.createGain(), low = ctx.createBiquadFilter(), press = ctx.createDynamicsCompressor(), out = ctx.createGain();
  low.type = 'lowshelf';
  press.threshold.value = -24;
  press.ratio.value = 4;
  press.attack.value = 0.001;
  press.release.value = 0.18;
  into.connect(low);
  press.connect(out);
  out.connect(ctx.destination);

  if (being === 'showman') {
    const front = ctx.createBiquadFilter();
    low.frequency.value = 190;
    low.gain.value = 4.5;
    front.type = 'peaking';
    front.frequency.value = 2600;
    front.gain.value = 2.5;
    low.connect(front).connect(press);
    out.gain.value = 0.94;
    return into;
  }

  low.frequency.value = 220;
  low.gain.value = 5;
  const rough = ctx.createWaveShaper(), dull = ctx.createBiquadFilter(), chest = ctx.createBiquadFilter(), floor = ctx.createBiquadFilter();
  // Room for what a phone can play: nothing below its reach, and more of the growl above it.
  floor.type = 'highpass';
  floor.frequency.value = 62;
  chest.type = 'peaking';
  chest.frequency.value = 620;
  chest.Q.value = 0.7;
  chest.gain.value = 5;
  rough.curve = grit(3);
  rough.oversample = '2x';
  dull.type = 'highshelf';
  dull.frequency.value = 4200;
  dull.gain.value = -5;
  low.connect(floor).connect(rough).connect(chest).connect(dull).connect(press);

  // Himself again, a moment later and never quite in tune, on either side: more than one of him.
  for (const [late, wander, side] of [[0.021, 0.0016, -0.7], [0.034, 0.0021, 0.7]]) {
    const wait = ctx.createDelay(0.1), sway = ctx.createOscillator(), depth = ctx.createGain(), level = ctx.createGain();
    wait.delayTime.value = late;
    sway.frequency.value = 0.31 + late * 6;
    depth.gain.value = wander;
    level.gain.value = 0.42;
    sway.connect(depth).connect(wait.delayTime);
    sway.start();
    dull.connect(wait).connect(level);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      level.connect(pan).connect(press);
    } else level.connect(press);
  }

  const hall = ctx.createConvolver(), far = ctx.createGain(), before = ctx.createDelay(0.2);
  hall.buffer = echo(ctx, 3.2, 0.8);
  before.delayTime.value = 0.06;
  far.gain.value = 0.85;
  dull.connect(before).connect(hall).connect(far).connect(out);
  out.gain.value = 0.5;
  return into;
}

/** The ground shakes: played as the dark side takes the desk. */
export function arrival(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02, room = ctx.createGain();
  room.gain.setValueAtTime(0.0001, now);
  room.gain.exponentialRampToValueAtTime(0.7, now + 0.75);
  room.gain.setValueAtTime(0.7, now + 0.95);
  room.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
  room.connect(ctx.destination);
  const stop = now + 3.5;
  // A drop from a growl to something you feel more than hear. The upper two are there for small speakers.
  for (const [from, to, loud, type] of [[74, 31, 0.34, 'sine'], [185, 62, 0.3, 'triangle'], [277, 93, 0.13, 'sawtooth'], [370, 125, 0.09, 'sawtooth']] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, now);
    o.frequency.exponentialRampToValueAtTime(to, now + 2.6);
    g.gain.value = loud;
    o.connect(g).connect(room);
    o.start(now);
    o.stop(stop);
  }
  const rush = ctx.createBufferSource(), sweep = ctx.createBiquadFilter(), breath = ctx.createGain();
  rush.buffer = echo(ctx, 3.4, 0.2);
  sweep.type = 'bandpass';
  sweep.Q.value = 0.8;
  sweep.frequency.setValueAtTime(240, now);
  sweep.frequency.exponentialRampToValueAtTime(1100, now + 0.85);
  sweep.frequency.exponentialRampToValueAtTime(130, now + 3);
  breath.gain.value = 2.6;
  rush.connect(sweep).connect(breath).connect(room);
  rush.start(now);
  rush.stop(stop);
  rush.onended = () => room.disconnect();
}
