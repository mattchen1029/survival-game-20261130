// All sound is synthesised with WebAudio: short oscillator and noise bursts, no audio
// files, no network. The context is created on the first user gesture (a click or key),
// so a page that only stages a screenshot stays silent.
export function createAudio() {
  let context = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
      const length = Math.floor(context.sampleRate * 0.3);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
    return context;
  }

  /** Resume (and create) the context: call from a user gesture. */
  function unlock() {
    const ctx = ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, duration, type, volume, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noise(duration, volume, lowpass) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx || !noiseBuffer) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  return {
    unlock,
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    chop() { noise(0.09, 0.25, 900); tone(140, 0.08, 'triangle', 0.12, 70); },
    pickup() { tone(660, 0.09, 'sine', 0.14, 990); },
    eat() { noise(0.12, 0.18, 1400); tone(300, 0.1, 'sine', 0.1, 180); },
    craft() { tone(523, 0.12, 'sine', 0.14); setTimeout(() => tone(784, 0.16, 'sine', 0.14), 90); },
    hurt() { tone(110, 0.25, 'sawtooth', 0.2, 55); noise(0.15, 0.2, 500); },
    wolfDie() { tone(220, 0.3, 'sawtooth', 0.14, 60); },
    growl() { tone(70, 0.5, 'sawtooth', 0.1, 50); },
    dawn() { tone(392, 0.2, 'sine', 0.12); setTimeout(() => tone(523, 0.25, 'sine', 0.12), 140); },
    click() { tone(880, 0.05, 'sine', 0.08); },
    denied() { tone(160, 0.12, 'square', 0.08, 120); },
  };
}
