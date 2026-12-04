import MathUtils from './MathUtils.js';

export default class AudioManager {
  static SIDEWALL_BOAST_RATE = 1.35;
  static #AMBIENCE_ENABLED = false;
  static #AMBIENCE = [
    { name: 'bubble', gain: .23 },
    { name: 'water-stream', gain: .22 },
    { name: 'fish-pass', gain: .22 }
  ];
  static #AMBIENCE_MIN_DELAY = 9000;
  static #AMBIENCE_MAX_DELAY = 19000;
  static #SWING_POWER_WEIGHT = .75;
  // Calibrate each material against the speeds typical of that contact.
  static #IMPACT_LEVELS = {
    racket: { quiet: .17, loud: .95, fullSpeed: 20 },
    defense: { quiet: .19, loud: .9, fullSpeed: 18 },
    smash: { quiet: .4, loud: 1, fullSpeed: 24 },
    bounce: { quiet: .09, loud: .76, fullSpeed: 9 },
    glass: { quiet: .09, loud: .75, fullSpeed: 15 },
    fence: { quiet: .09, loud: .75, fullSpeed: 15 },
    net: { quiet: .08, loud: .62, fullSpeed: 16 }
  };
  #settings;
  #context;
  #master;
  #filter;
  #buffers = new Map();
  #loading;
  #ambienceTimer;
  #ambienceSource;
  #lastAmbience;
  #unsubscribeSettings;
  #active = false;
  #sources = new Set();
  #errors = [];
  constructor(settings) {
    this.#settings = settings;
    this.#unsubscribeSettings = settings.onChange(key => {
      if (key === 'sound' || key === 'volume') this.#volume();
    });
  }
  async start() {
    this.#active = true;
    this.#volume();
    try {
      if (!this.#context) {
        this.#context = new (window.AudioContext || window.webkitAudioContext)();
        this.#master = this.#context.createGain();
        this.#filter = this.#context.createBiquadFilter();
        this.#filter.type = 'lowpass'; this.#filter.frequency.value = 1450; this.#filter.Q.value = 0.6;
        this.#filter.connect(this.#master); this.#master.connect(this.#context.destination);
        this.#volume();
        const samples = ['racket', 'defense', 'bounce', 'glass', 'fence', 'net', 'point', 'point-loss', 'boast', 'smash'];
        if (AudioManager.#AMBIENCE_ENABLED) samples.push(...AudioManager.#AMBIENCE.map(({ name }) => name));
        this.#loading = Promise.all(samples.map(async name => {
          try {
            const response = await fetch(new URL(`../resources/${name}.mp3`, import.meta.url));
            if (!response.ok) return;
            this.#buffers.set(name, await this.#context.decodeAudioData(await response.arrayBuffer()));
          } catch (error) { this.#errors.push(`${name}: ${error.message}`); }
        }));
      }
      await this.#context.resume();
      await this.#loading;
      this.#volume();
    } catch (error) { this.#errors.push(error.message); }
  }
  #volume() {
    if (!this.#master || this.#context.state === 'closed') return;
    const level = this.#active && this.#settings.get('sound') ? this.#settings.get('volume') : 0;
    this.#master.gain.setTargetAtTime(level, this.#context.currentTime, 0.06);
    if (level > 0) this.#scheduleAmbience();
    else {
      clearTimeout(this.#ambienceTimer);
      this.#ambienceTimer = undefined;
      this.#ambienceSource?.stop(this.#context.currentTime + .12);
      this.#ambienceSource = undefined;
    }
  }
  #scheduleAmbience() {
    if (this.#ambienceTimer !== undefined) return;
    const available = AudioManager.#AMBIENCE.filter(({ name }) => this.#buffers.has(name));
    if (available.length === 0) return;
    const choices = available.length > 1 ? available.filter(({ name }) => name !== this.#lastAmbience) : available;
    const delay = MathUtils.lerp(AudioManager.#AMBIENCE_MIN_DELAY, AudioManager.#AMBIENCE_MAX_DELAY, Math.random());
    this.#ambienceTimer = setTimeout(() => {
      this.#ambienceTimer = undefined;
      if (this.#context.state === 'running') {
        const { name, gain } = choices[Math.floor(Math.random() * choices.length)];
        const rate = MathUtils.lerp(.92, 1.08, Math.random());
        const side = Math.random() < .5 ? -1 : 1;
        const moving = name === 'fish-pass';
        const pan = moving ? side * .65 : side * Math.random() * .35;
        this.#ambienceSource = this.#source(name, pan, gain, rate, moving ? -pan : undefined);
        this.#ambienceSource.start();
        this.#lastAmbience = name;
      }
      this.#scheduleAmbience();
    }, delay);
  }
  #source(name, pan, gain = 1, rate = 1, endPan) {
    const source = this.#context.createBufferSource(); source.buffer = this.#buffers.get(name); source.playbackRate.value = rate;
    const panner = this.#context.createStereoPanner(); panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    if (endPan !== undefined) {
      const start = this.#context.currentTime;
      panner.pan.setValueAtTime(pan, start);
      panner.pan.linearRampToValueAtTime(endPan, start + source.buffer.duration / rate);
    }
    const volume = this.#context.createGain(); volume.gain.value = gain;
    source.connect(panner); panner.connect(volume); volume.connect(this.#filter);
    this.#sources.add(source);
    source.onended = () => {
      source.disconnect(); panner.disconnect(); volume.disconnect(); this.#sources.delete(source);
      if (this.#ambienceSource === source) this.#ambienceSource = undefined;
    };
    return source;
  }
  playImpact(name, x, speed, swingPower) {
    const { quiet, loud, fullSpeed } = AudioManager.#IMPACT_LEVELS[name] ?? AudioManager.#IMPACT_LEVELS.racket;
    const speedStrength = MathUtils.clamp(speed / fullSpeed, 0, 1);
    // Two swings with different charge can launch nearly the same shot.
    const strength = swingPower === undefined ? speedStrength :
      MathUtils.lerp(speedStrength, MathUtils.clamp(swingPower, 0, 1), AudioManager.#SWING_POWER_WEIGHT);
    this.play(name, x, MathUtils.lerp(quiet, loud, strength));
  }
  play(name, x = 0, gain = 1) {
    const sidewall = name === 'sidewall-boast', sample = sidewall ? 'boast' : name;
    if (!this.#active || !this.#settings.get('sound') || !this.#buffers.has(sample) || this.#context?.state !== 'running') return;
    const pitch = sidewall ? AudioManager.SIDEWALL_BOAST_RATE : 1;
    this.#source(sample, x / 6, gain, pitch * (0.96 + Math.random() * 0.08)).start();
  }
  pause() { this.#active = false; this.#volume(); }
  resume() { this.#active = true; this.#context?.resume().catch(() => {}); this.#volume(); }
  get loaded() { return [...this.#buffers.keys()]; }
  get diagnostics() { return { state: this.#context?.state || 'not-started', loaded: this.loaded, errors: [...this.#errors] }; }
  ready() { return this.#loading || Promise.resolve(); }
  dispose() {
    this.pause();
    this.#unsubscribeSettings();
    for (const source of this.#sources) { try { source.stop(); } catch { /* Already ended. */ } }
    this.#context?.close();
  }
}
