// Every sound is synthesised with WebAudio — no audio files. A puttering
// piston engine, slipstream wind, gate chimes, touchdown thumps and the
// warning horn, all following the flight state.
export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(this.engineFilter);
    this.oscA.start(); this.oscB.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;
    const windSource = ctx.createBufferSource();
    windSource.buffer = noise; windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900; windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    windSource.connect(windFilter).connect(this.windGain).connect(this.master);
    windSource.start();
  }

  update(s) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 42 + s.throttle * 96 + s.speed * 0.35;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + s.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(s.phase === 'flying' ? 0.05 + s.throttle * 0.11 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(Math.min(0.16, s.speed * 0.0016), t, 0.2);
  }

  tone(freq, when, duration, gain = 0.16, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime + when);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
    osc.connect(g).connect(this.master);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + duration + 0.05);
  }

  noiseBurst(duration, gain, freq) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter).connect(g).connect(this.master);
    source.start();
    source.stop(ctx.currentTime + duration + 0.05);
  }

  event(name) {
    if (!this.ctx) return;
    if (name === 'ring') { this.tone(880, 0, 0.32); this.tone(1318, 0.09, 0.42); this.tone(1760, 0.18, 0.5, 0.1); }
    else if (name === 'takeoff') { this.tone(523, 0, 0.3, 0.12); this.tone(784, 0.12, 0.45, 0.12); }
    else if (name === 'touchdown') { this.noiseBurst(0.22, 0.2, 500); this.tone(392, 0.05, 0.3, 0.1); }
    else if (name === 'thud') this.noiseBurst(0.4, 0.34, 320);
    else if (name === 'crash') { this.noiseBurst(1.1, 0.5, 240); this.tone(98, 0, 1.0, 0.2, 'triangle'); }
    else if (name === 'complete') [523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.14, 0.6, 0.15));
    else if (name === 'warning') { this.tone(660, 0, 0.18, 0.12, 'square'); this.tone(660, 0.24, 0.18, 0.12, 'square'); }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
