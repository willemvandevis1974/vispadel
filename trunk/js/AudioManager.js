export default class AudioManager {
  static SIDEWALL_BOAST_RATE = 1.35;
  static #AMBIENCE_GAIN = 0.27;
  #settings;
  #context;
  #master;
  #filter;
  #buffers = new Map();
  #loading;
  #ambient;
  #active = false;
  #sources = new Set();
  #errors = [];
  constructor(settings) {
    this.#settings = settings;
    settings.onChange(() => this.#volume());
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
        this.#loading = Promise.all(['ocean', 'racket', 'bounce', 'glass', 'fence', 'net', 'bubble', 'point', 'boast', 'smash'].map(async name => {
          try {
            const response = await fetch(new URL(`../resources/${name}.mp3`, import.meta.url));
            if (!response.ok) return;
            this.#buffers.set(name, await this.#context.decodeAudioData(await response.arrayBuffer()));
          } catch (error) { this.#errors.push(`${name}: ${error.message}`); }
        }));
      }
      await this.#context.resume();
      await this.#loading;
      if (this.#active && !this.#ambient && this.#buffers.has('ocean')) {
        this.#ambient = this.#source('ocean', 0, AudioManager.#AMBIENCE_GAIN);
        this.#ambient.loop = true;
        this.#ambient.start();
      }
    } catch (error) { this.#errors.push(error.message); }
  }
  #volume() {
    if (this.#master) this.#master.gain.setTargetAtTime(this.#active && this.#settings.get('sound') ? this.#settings.get('volume') : 0, this.#context.currentTime, 0.06);
  }
  #source(name, pan, gain = 1, rate = 1) {
    const source = this.#context.createBufferSource(); source.buffer = this.#buffers.get(name); source.playbackRate.value = rate;
    const panner = this.#context.createStereoPanner(); panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    const volume = this.#context.createGain(); volume.gain.value = gain;
    source.connect(panner); panner.connect(volume); volume.connect(this.#filter);
    this.#sources.add(source);
    source.onended = () => { source.disconnect(); panner.disconnect(); volume.disconnect(); this.#sources.delete(source); };
    return source;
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
  dispose() { for (const source of this.#sources) { try { source.stop(); } catch { /* Already ended. */ } } this.#context?.close(); }
}
