let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a crisp 1-second two-tone notification chime using Web Audio API.
 * Works completely offline in both browser and Capacitor Android APK.
 */
export function playReminderSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    // Master gain for smooth ~1.0s envelope
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.exponentialRampToValueAtTime(0.28, now + 0.03);
    master.gain.setValueAtTime(0.25, now + 0.45);
    master.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    master.connect(ctx.destination);

    // First chime tone (C6 - 1046.5 Hz)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.setValueAtTime(1046.5, now + 0.16);

    // Second gentle harmonic bell (E6 -> G6)
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.35, now + 0.18);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
    osc2.frequency.setValueAtTime(1318.5, now + 0.16);
    osc2.frequency.exponentialRampToValueAtTime(1568.0, now + 0.55);

    osc1.connect(master);
    osc2.connect(g2);
    g2.connect(master);

    osc1.start(now);
    osc2.start(now + 0.16);
    osc1.stop(now + 1.0);
    osc2.stop(now + 1.0);
  } catch {
    // Browser may block autoplay before first user gesture
  }
}
