import type { ReactionEmoji } from "@shengji/shared";

const MUTE_STORAGE_KEY = "shengji:muted";

export type PlaySfxKind = "single" | "pair" | "tractor" | "throw" | "ruff";
export type DeclareSfxKind = "single" | "pair";

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let mutedCache: boolean | null = null;

function readMutedStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMutedStorage(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (muted) window.localStorage.setItem(MUTE_STORAGE_KEY, "1");
    else window.localStorage.removeItem(MUTE_STORAGE_KEY);
  } catch {
    // Ignore storage quota / privacy-mode errors.
  }
}

export function isMuted(): boolean {
  if (mutedCache === null) mutedCache = readMutedStorage();
  return mutedCache;
}

export function setMuted(muted: boolean): void {
  mutedCache = muted;
  writeMutedStorage(muted);
}

export function toggleMuted(): boolean {
  const next = !isMuted();
  setMuted(next);
  return next;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.15));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function withAudio(fn: (ctx: AudioContext, now: number) => void): void {
  if (isMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    fn(ctx, ctx.currentTime);
  } catch {
    // Ignore transient audio scheduling errors in restricted environments.
  }
}

interface ToneOptions {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start: number;
  duration: number;
  gain: number;
  lowpassFreq?: number;
}

function playTone(ctx: AudioContext, opts: ToneOptions): void {
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freq, opts.start);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), opts.start + opts.duration);
  }

  gainNode.gain.setValueAtTime(0.0001, opts.start);
  gainNode.gain.linearRampToValueAtTime(opts.gain, opts.start + Math.min(0.012, opts.duration * 0.25));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

  if (opts.lowpassFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.lowpassFreq, opts.start);
    osc.connect(filter);
    filter.connect(gainNode);
  } else {
    osc.connect(gainNode);
  }

  gainNode.connect(ctx.destination);
  osc.start(opts.start);
  osc.stop(opts.start + opts.duration + 0.02);
}

interface NoiseClickOptions {
  start: number;
  duration: number;
  filterType: BiquadFilterType;
  freq: number;
  q?: number;
  gain: number;
}

function playNoiseClick(ctx: AudioContext, opts: NoiseClickOptions): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.freq, opts.start);
  if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, opts.start);

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.0001, opts.start);
  gainNode.gain.linearRampToValueAtTime(opts.gain, opts.start + 0.004);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

  src.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(ctx.destination);
  src.start(opts.start);
  src.stop(opts.start + opts.duration + 0.01);
}

function lowThump(ctx: AudioContext, start: number, freq = 115, gain = 0.12, duration = 0.09): void {
  playTone(ctx, {
    freq,
    endFreq: Math.max(36, freq * 0.38),
    type: "sine",
    start,
    duration,
    gain,
    lowpassFreq: 320,
  });
}

function cardSnap(ctx: AudioContext, start: number, pitch = 190, gain = 0.09): void {
  playNoiseClick(ctx, { start, duration: 0.045, filterType: "bandpass", freq: 1500, q: 1.4, gain: gain * 1.2 });
  playTone(ctx, { freq: pitch, endFreq: Math.max(45, pitch * 0.45), type: "triangle", start, duration: 0.055, gain });
}

function deal(): void {
  withAudio((ctx, now) => {
    playNoiseClick(ctx, { start: now, duration: 0.032, filterType: "bandpass", freq: 2100, q: 1.8, gain: 0.055 });
    playTone(ctx, { freq: 340, endFreq: 180, type: "sine", start: now, duration: 0.03, gain: 0.035 });
  });
}

function select(): void {
  withAudio((ctx, now) => {
    playTone(ctx, { freq: 680, endFreq: 460, type: "sine", start: now, duration: 0.032, gain: 0.04 });
  });
}

function play(kind: PlaySfxKind): void {
  withAudio((ctx, now) => {
    switch (kind) {
      case "single":
        cardSnap(ctx, now, 195, 0.095);
        lowThump(ctx, now, 118, 0.09, 0.075);
        break;
      case "pair":
        cardSnap(ctx, now, 180, 0.095);
        cardSnap(ctx, now + 0.042, 225, 0.1);
        lowThump(ctx, now + 0.015, 110, 0.145, 0.1);
        break;
      case "tractor":
        cardSnap(ctx, now, 175, 0.09);
        cardSnap(ctx, now + 0.045, 220, 0.095);
        cardSnap(ctx, now + 0.09, 275, 0.11);
        lowThump(ctx, now, 105, 0.14, 0.1);
        lowThump(ctx, now + 0.085, 130, 0.18, 0.125);
        break;
      case "throw":
        for (let i = 0; i < 4; i++) {
          cardSnap(ctx, now + i * 0.034, 185 + i * 32, 0.085);
        }
        lowThump(ctx, now, 100, 0.15, 0.11);
        lowThump(ctx, now + 0.1, 135, 0.19, 0.135);
        break;
      case "ruff":
        lowThump(ctx, now, 128, 0.21, 0.165);
        playTone(ctx, { freq: 155, endFreq: 52, type: "triangle", start: now, duration: 0.14, gain: 0.15 });
        playNoiseClick(ctx, { start: now, duration: 0.06, filterType: "bandpass", freq: 1700, q: 1.1, gain: 0.145 });
        playTone(ctx, { freq: 523.25, endFreq: 587.33, type: "sine", start: now + 0.02, duration: 0.15, gain: 0.065 });
        break;
    }
  });
}

/** Gentle, warm two-note chime when play returns to the user's seat. */
function yourTurn(): void {
  withAudio((ctx, now) => {
    playTone(ctx, { freq: 523.25, type: "sine", start: now, duration: 0.14, gain: 0.048, lowpassFreq: 1800 });
    playTone(ctx, { freq: 659.25, type: "sine", start: now + 0.075, duration: 0.24, gain: 0.055, lowpassFreq: 2000 });
  });
}

function declare(kind: DeclareSfxKind): void {
  withAudio((ctx, now) => {
    if (kind === "single") {
      playTone(ctx, { freq: 523.25, type: "triangle", start: now, duration: 0.14, gain: 0.085 });
      playTone(ctx, { freq: 783.99, type: "sine", start: now + 0.075, duration: 0.22, gain: 0.095 });
    } else {
      // Dramatic 反主 two-part chord
      playTone(ctx, { freq: 392.0, type: "triangle", start: now, duration: 0.18, gain: 0.07 });
      playTone(ctx, { freq: 493.88, type: "triangle", start: now, duration: 0.18, gain: 0.07 });
      playTone(ctx, { freq: 587.33, type: "sine", start: now, duration: 0.18, gain: 0.07 });
      playTone(ctx, { freq: 783.99, type: "sine", start: now + 0.095, duration: 0.28, gain: 0.1 });
      playTone(ctx, { freq: 987.77, type: "sine", start: now + 0.095, duration: 0.28, gain: 0.075 });
    }
  });
}

function points(amount: number): void {
  if (amount <= 0) return;
  withAudio((ctx, now) => {
    playTone(ctx, { freq: 880, type: "sine", start: now, duration: 0.16, gain: 0.065 });
    playTone(ctx, { freq: 1318.5, type: "sine", start: now + 0.045, duration: 0.2, gain: 0.06 });
    if (amount >= 15) {
      playTone(ctx, { freq: 1760, type: "sine", start: now + 0.095, duration: 0.24, gain: 0.055 });
    }
  });
}

/** Trick resolved: a bright rising sparkle when your team takes it, a soft dip when they do. */
function trickWon(mine: boolean): void {
  withAudio((ctx, now) => {
    if (mine) {
      [783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => {
        playTone(ctx, { freq, type: i % 2 ? "sine" : "triangle", start: now + i * 0.05, duration: 0.18, gain: 0.06 });
      });
    } else {
      playTone(ctx, { freq: 392, endFreq: 330, type: "sine", start: now, duration: 0.2, gain: 0.04, lowpassFreq: 1400 });
    }
  });
}

function reject(): void {
  withAudio((ctx, now) => {
    playTone(ctx, {
      freq: 135,
      endFreq: 95,
      type: "sawtooth",
      start: now,
      duration: 0.17,
      gain: 0.065,
      lowpassFreq: 380,
    });
  });
}

function kittyCapture(): void {
  withAudio((ctx, now) => {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playTone(ctx, { freq, type: "triangle", start: now + i * 0.065, duration: 0.22, gain: 0.08 });
    });
  });
}

function victory(): void {
  withAudio((ctx, now) => {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, i) => {
      const isFinal = i === notes.length - 1;
      playTone(ctx, {
        freq,
        type: i % 2 === 0 ? "triangle" : "sine",
        start: now + i * 0.075,
        duration: isFinal ? 0.45 : 0.22,
        gain: isFinal ? 0.1 : 0.08,
      });
    });
  });
}

/** Two short, low snorts. */
function pig(): void {
  withAudio((ctx, now) => {
    [0, 0.17].forEach((at, i) => {
      playTone(ctx, { freq: 210 - i * 30, endFreq: 105, type: "sawtooth", start: now + at, duration: 0.13, gain: 0.13, lowpassFreq: 620 });
      playNoiseClick(ctx, { start: now + at, duration: 0.1, filterType: "bandpass", freq: 480, q: 3, gain: 0.16 });
    });
    lowThump(ctx, now, 95, 0.2, 0.16);
  });
}

/** A wavering bleat. */
function sheep(): void {
  withAudio((ctx, now) => {
    for (let i = 0; i < 6; i++) {
      playTone(ctx, { freq: i % 2 ? 520 : 590, endFreq: i % 2 ? 500 : 560, type: "triangle", start: now + i * 0.055, duration: 0.075, gain: 0.075, lowpassFreq: 2200 });
    }
  });
}

/** Taking points: heavier the more they weigh. */
function weight(amount: number): void {
  withAudio((ctx, now) => {
    lowThump(ctx, now, 120, Math.min(0.24, 0.08 + amount / 700), 0.16);
    playTone(ctx, { freq: 330, endFreq: 220, type: "triangle", start: now + 0.02, duration: 0.2, gain: 0.05 });
  });
}

function reaction(emoji: ReactionEmoji): void {
  withAudio((ctx, now) => {
    switch (emoji) {
      case "laugh":
        [660, 880, 740, 988].forEach((freq, i) => {
          playTone(ctx, { freq, type: "sine", start: now + i * 0.055, duration: 0.075, gain: 0.055 });
        });
        break;
      case "sad":
        playTone(ctx, { freq: 440, endFreq: 277.18, type: "triangle", start: now, duration: 0.24, gain: 0.065 });
        playTone(ctx, { freq: 329.63, endFreq: 220, type: "sine", start: now + 0.14, duration: 0.26, gain: 0.05 });
        break;
      case "angry":
        playTone(ctx, { freq: 145, endFreq: 98, type: "sawtooth", start: now, duration: 0.16, gain: 0.06, lowpassFreq: 420 });
        playTone(ctx, { freq: 130, endFreq: 86, type: "sawtooth", start: now + 0.11, duration: 0.18, gain: 0.06, lowpassFreq: 380 });
        break;
    }
  });
}

export const sfx = {
  isMuted,
  setMuted,
  toggleMuted,
  deal,
  select,
  play,
  yourTurn,
  declare,
  points,
  trickWon,
  reject,
  kittyCapture,
  victory,
  pig,
  sheep,
  weight,
  reaction,
};
