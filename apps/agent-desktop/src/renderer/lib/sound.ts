/** Subtle Web Audio API chime played when a background turn or routine completes. */
export function playCompletionChime(volumePercent: number): void {
  const clamped = Math.max(0, Math.min(100, Number(volumePercent) || 0));
  if (clamped <= 0) return;
  const Ctor =
    typeof window !== 'undefined'
      ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!Ctor) return;
  try {
    const ctx = new Ctor();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const peak = (clamped / 100) * 0.14;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc1.frequency.setValueAtTime(880, now + 0.09); // A5
    osc1.connect(gain);
    osc1.start(now);
    osc1.stop(now + 0.34);
    osc1.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Audio unavailable or blocked by autoplay policy
  }
}
