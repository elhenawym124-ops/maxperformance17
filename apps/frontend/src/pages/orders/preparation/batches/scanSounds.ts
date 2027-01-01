import type { ScanVerdict } from "./types";

type Tone = { freq: number; start: number; length: number };

const TONES: Record<ScanVerdict, Tone[]> = {
  OK: [{ freq: 1200, start: 0, length: 0.12 }],
  STOP: [
    { freq: 220, start: 0, length: 0.45 },
    { freq: 220, start: 0.55, length: 0.45 },
  ],
  ALREADY: [{ freq: 600, start: 0, length: 0.3 }],
};

let audioCtx: AudioContext | null = null;

/** Never throws: audio may be blocked or missing. */
export const playScanSound = (verdict: ScanVerdict): void => {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx = audioCtx ?? new Ctor();
    const ctx = audioCtx;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    TONES[verdict].forEach(({ freq, start, length }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + start;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.3, at);
      gain.gain.exponentialRampToValueAtTime(0.01, at + length);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + length);
    });
  } catch {
    // audio blocked
  }
  if (verdict === "STOP") {
    try {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([300, 100, 300]);
      }
    } catch {
      // vibration unavailable
    }
  }
};
