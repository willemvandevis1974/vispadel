export default class Settings {
  #values = { mode: 'arcade', assistance: 'balanced', aiDifficulty: 'easy', ballSpeed: 1, playerSide: 'right', bodyHits: false, keepNear: false, sound: true, volume: 0.65 };
  #listeners = new Set();
  #storage;
  constructor(storage = globalThis.localStorage) {
    this.#storage = storage;
    try {
      const saved = JSON.parse(storage?.getItem('deep-court.settings.v1') || '{}');
      for (const [key, value] of Object.entries(saved)) if (this.#valid(key, value)) this.#values[key] = value;
    } catch { /* Storage is optional (private browsing and local file previews). */ }
  }
  get(key) { return this.#values[key]; }
  set(key, value) {
    if (!this.#valid(key, value)) return;
    this.#values[key] = value;
    try { this.#storage?.setItem('deep-court.settings.v1', JSON.stringify(this.#values)); } catch { /* Optional. */ }
    this.#listeners.forEach(listener => listener(key, value));
  }
  onChange(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }
  #valid(key, value) {
    return ({ mode: ['arcade', 'match'], assistance: ['precise', 'balanced'], aiDifficulty: ['easy', 'medium', 'hard'],
      playerSide: ['left', 'right'] }[key]?.includes(value)) ||
      (['sound', 'bodyHits', 'keepNear'].includes(key) && typeof value === 'boolean') ||
      (key === 'volume' && Number.isFinite(value) && value >= 0 && value <= 1) ||
      (key === 'ballSpeed' && Number.isFinite(value) && value >= .75 && value <= 2);
  }
}
