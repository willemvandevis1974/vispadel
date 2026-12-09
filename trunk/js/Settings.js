const PRESETS = Object.freeze({
  easy: Object.freeze({ assistance: 'balanced', swingBuffer: .20, aiDifficulty: 'easy', ballSpeed: 1, bodyHits: false }),
  medium: Object.freeze({ assistance: 'balanced', swingBuffer: .16, aiDifficulty: 'medium', ballSpeed: 1.10, bodyHits: false }),
  hard: Object.freeze({ assistance: 'balanced', swingBuffer: .12, aiDifficulty: 'hard', ballSpeed: 1.20, bodyHits: true }),
  extreme: Object.freeze({ assistance: 'precise', swingBuffer: .08, aiDifficulty: 'extreme', ballSpeed: 1.30, bodyHits: true })
});

export default class Settings {
  static PLAYER_NAME_LIMIT = 24;
  #values = { mode: 'arcade', participation: 'play', difficulty: 'easy', partnerDifficulty: 'match',
    playerName: '', playerSide: 'right', firstPerson: false, sound: true, volume: 0.65 };
  #listeners = new Set();
  #storage;
  constructor(storage = globalThis.localStorage) {
    this.#storage = storage;
    try {
      const saved = JSON.parse(storage?.getItem('deep-court.settings.v1') || '{}');
      for (const [key, value] of Object.entries(saved)) this.#assign(key, value);
    } catch { /* Storage is optional (private browsing and local file previews). */ }
  }
  get preset() { return PRESETS[this.#values.difficulty]; }
  get partnerDifficulty() { return (PRESETS[this.#values.partnerDifficulty] ?? this.preset).aiDifficulty; }
  get(key) { return this.#values[key]; }
  set(key, value) {
    if (!this.#assign(key, value)) return;
    const savedValue = this.#values[key];
    try { this.#storage?.setItem('deep-court.settings.v1', JSON.stringify(this.#values)); } catch { /* Optional. */ }
    this.#listeners.forEach(listener => listener(key, savedValue));
  }
  onChange(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  #assign(key, value) {
    if (key === 'playerName' && typeof value === 'string') value = value.trim();
    if (!this.#valid(key, value)) return false;
    this.#values[key] = value;
    return true;
  }
  #valid(key, value) {
    if (key === 'difficulty') return typeof value === 'string' && Object.hasOwn(PRESETS, value);
    if (key === 'partnerDifficulty') return value === 'match' || (typeof value === 'string' && Object.hasOwn(PRESETS, value));
    if (key === 'participation') return ['play', 'watch'].includes(value);
    if (key === 'mode') return ['arcade', 'match'].includes(value);
    if (key === 'playerName') return typeof value === 'string' && value.length <= Settings.PLAYER_NAME_LIMIT && !/[\r\n]/.test(value);
    if (key === 'playerSide') return ['left', 'right'].includes(value);
    if (key === 'volume') return Number.isFinite(value) && value >= 0 && value <= 1;
    return ['sound', 'firstPerson'].includes(key) && typeof value === 'boolean';
  }
}
