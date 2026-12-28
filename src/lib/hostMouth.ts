/**
 * What the AI Master's mouth does while it speaks.
 *
 * With the Gemini voice we hold the sound, so the mouth follows the real thing:
 * how loud it is this very moment, and whether it is a round vowel or a wide
 * one. The browser's own voice cannot be listened to and a muted one makes no
 * sound at all, so then the mouth follows the letters at speaking pace.
 */
export interface VoiceNow {
  /** 1 while there is speech, 0 when there is none. */
  talk: number;
  /** 0 to 1: how far the sound opens the mouth. */
  loud: number;
  /** 0 for a wide sound such as "ee", 1 for a round one such as "oo". */
  round: number;
}

const QUIET: VoiceNow = { talk: 0, loud: 0, round: 0.4 };
/** Letters per second at an ordinary speaking pace. */
const PACE = 14.5;
/** The same for his dark side, who is in no hurry. */
const SLOW_PACE = 10.5;
/** How open and how round each sound is. Anything not listed is a consonant that nearly closes the lips. */
const SOUNDS: Record<string, [number, number]> = {
  a: [0.95, 0.25], e: [0.7, 0.05], i: [0.6, 0], o: [0.85, 0.95], u: [0.55, 1], y: [0.45, 0.1],
  w: [0.35, 1], r: [0.4, 0.55], l: [0.45, 0.2], h: [0.5, 0.3], s: [0.22, 0], z: [0.22, 0], t: [0.28, 0.1], d: [0.3, 0.1], n: [0.3, 0.1], k: [0.35, 0.2], g: [0.35, 0.3], c: [0.32, 0.2], j: [0.3, 0.6],
  m: [0, 0.3], b: [0, 0.3], p: [0, 0.3], f: [0.1, 0.1], v: [0.12, 0.1],
};

/** The mouth for one place in a line of text. Between two letters it is on its way from one to the next. */
export function mouthAt(text: string, place: number): VoiceNow {
  if (place < 0 || place >= text.length) return QUIET;
  const sound = (i: number): [number, number] => {
    const c = text[i]?.toLowerCase() ?? ' ';
    if (/[.,!?;:…—\s]/.test(c)) return [/\s/.test(c) ? 0.12 : 0, 0.4];
    return SOUNDS[c] ?? [0.4, 0.3];
  };
  const i = Math.floor(place), k = place - i, [a, x] = sound(i), [b, y] = sound(i + 1);
  return { talk: 1, loud: a + (b - a) * k, round: x + (y - x) * k };
}

const seconds = () => (typeof performance === 'undefined' ? Date.now() : performance.now()) / 1000;

export class HostMouth {
  private ctx: AudioContext | null = null;
  private meter: AnalyserNode | null = null;
  private out: AudioNode | null = null;
  private wave = new Uint8Array(1024);
  private bands = new Uint8Array(512);
  /** When the sound that has been queued starts and ends, on the audio clock. */
  private from = 0;
  private until = 0;
  /** Following letters instead of sound. */
  private line: { text: string; began: number; pace: number } | null = null;
  /** A line was asked for, and until when it is worth waiting for. */
  private due = 0;

  /** Where the sound has to pass, on its way to `out`. Listened to here, before anything is done to it. */
  through(ctx: AudioContext, out: AudioNode): AudioNode {
    if (!this.meter || this.ctx !== ctx) {
      this.meter = ctx.createAnalyser();
      this.meter.fftSize = 1024;
      this.meter.smoothingTimeConstant = 0.35;
      this.ctx = ctx;
      this.out = null;
    }
    if (this.out !== out) {
      this.meter.disconnect();
      this.meter.connect(out);
      this.out = out;
    }
    return this.meter;
  }

  expect(ms: number): void {
    this.due = seconds() + ms / 1000;
  }

  heard(from: number, until: number): void {
    if (!this.until) this.from = from;
    this.until = until;
    this.due = 0;
    this.line = null;
  }

  mime(text: string, slow = false): void {
    this.due = 0;
    this.line = { text, began: seconds(), pace: slow ? SLOW_PACE : PACE };
  }

  /** The voice has reached this letter, which corrects our guess of its pace. */
  at(letter: number): void {
    if (this.line) this.line.began = seconds() - letter / this.line.pace;
  }

  hush(): void {
    this.line = null;
    this.from = this.until = this.due = 0;
  }

  busy(): boolean {
    if (this.due > seconds()) return true;
    if (this.line) return (seconds() - this.line.began) * this.line.pace < this.line.text.length;
    return !!this.ctx && this.until > 0 && this.ctx.currentTime < this.until;
  }

  now(): VoiceNow {
    if (this.line) return mouthAt(this.line.text, (seconds() - this.line.began) * this.line.pace);
    const at = this.ctx?.currentTime ?? 0;
    if (!this.meter || !this.until || at < this.from || at > this.until + 0.1) return QUIET;
    this.meter.getByteTimeDomainData(this.wave);
    let sum = 0;
    for (const x of this.wave) sum += ((x - 128) / 128) ** 2;
    this.meter.getByteFrequencyData(this.bands);
    // Round vowels keep their strength below 700 Hz, wide ones have plenty between 1.5 and 3.5 kHz.
    const width = this.ctx!.sampleRate / 1024, power = (low: number, high: number) => {
      let total = 0;
      const a = Math.floor(low / width), b = Math.min(this.bands.length, Math.ceil(high / width));
      for (let i = a; i < b; i += 1) total += this.bands[i];
      return total / Math.max(1, b - a);
    };
    const low = power(200, 700), high = power(1500, 3500);
    return { talk: 1, loud: Math.min(1, Math.max(0, Math.sqrt(sum / this.wave.length) * 5.2 - 0.05)), round: low + high < 8 ? 0.4 : Math.min(1, Math.max(0, 1.25 - (high / Math.max(1, low)) * 1.35)) };
  }
}
