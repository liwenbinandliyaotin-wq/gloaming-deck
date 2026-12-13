// The Gloaming Deck — procedural card-table sounds, no audio files.
// A context is created on the first click or keypress (autoplay rules),
// each cue is a pair of short oscillator notes, M toggles mute.

export function createTableAudio() {
  let ctx = null;
  let muted = false;

  function open() {
    if (!ctx && !muted) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) ctx = new Ctor();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function note(freq, length, wave, volume, offset = 0) {
    const audio = open();
    if (!audio || muted) return;
    const at = audio.currentTime + offset;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  return {
    unlock: open,
    toggle() {
      muted = !muted;
      return muted;
    },
    drawCard() { note(520, 0.07, 'triangle', 0.04); },
    playCard() { note(392, 0.1, 'triangle', 0.07); note(587, 0.12, 'triangle', 0.06, 0.06); },
    hit() { note(160, 0.14, 'sawtooth', 0.06); },
    block() { note(240, 0.1, 'square', 0.035); },
    hurt() { note(220, 0.22, 'sawtooth', 0.06); note(147, 0.28, 'sawtooth', 0.05, 0.1); },
    coin() { note(988, 0.09, 'sine', 0.06); note(1319, 0.14, 'sine', 0.05, 0.07); },
    win() { [523, 659, 784, 1047].forEach((f, i) => note(f, 0.24, 'triangle', 0.07, i * 0.12)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => note(f, 0.3, 'triangle', 0.07, i * 0.16)); },
    click() { note(700, 0.05, 'sine', 0.04); },
  };
}
