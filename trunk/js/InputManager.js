import MathUtils from './MathUtils.js';
import ShotIntent from './ShotIntent.js';
import CourtView from './CourtView.js';

export default class InputManager {
  #keys = new Set();
  #charges = { space: 0, attack: 0, defense: 0 };
  #suppressed = new Set();
  #released = null;
  #virtual = { x: 0, y: 0 };
  #abort = new AbortController();
  #onPause;
  #onInterrupt;
  #enabled = false;
  #stopToAim = false;
  #canPrepare;
  #preparing = false;
  #resetListeners = new Set();
  #view;
  constructor(onPause, onInterrupt = onPause, canPrepare = () => true, view = new CourtView()) {
    this.#onPause = onPause;
    this.#onInterrupt = onInterrupt;
    this.#canPrepare = canPrepare;
    this.#view = view;
    const options = { signal: this.#abort.signal };
    window.addEventListener('keydown', event => this.#key(event, true), options);
    window.addEventListener('keyup', event => this.#key(event, false), options);
    // Focus can move to browser controls while the court remains visible.
    // Clear held inputs here; only a hidden document should auto-pause play.
    window.addEventListener('blur', () => this.reset(), options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.#onInterrupt(); } }, options);
  }
  set enabled(value) { this.#enabled = value; this.reset(); }
  get enabled() { return this.#enabled; }
  set stopToAim(value) {
    if (this.#stopToAim === value) return;
    this.#stopToAim = value; this.reset();
  }
  get stopToAim() { return this.#stopToAim; }
  get preparing() { return this.#preparing && this.#canPrepare(); }
  onReset(listener) { this.#resetListeners.add(listener); return () => this.#resetListeners.delete(listener); }
  get charge() { return Math.max(...Object.values(this.#charges)); }
  preview(end = -1) {
    const button = ['defense', 'space', 'attack'].find(type => this.#held(type) && !this.#suppressed.has(type));
    return button ? this.#command({ button, charge: this.charge, aim: this.#direction(this.preparing) }, end) : null;
  }
  #key(event, down) {
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
    if (event.code === 'Escape' && down && !event.repeat) { this.#onPause(); return; }
    const supported = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'];
    if (!supported.includes(event.code) || !this.#enabled) return;
    event.preventDefault();
    this.#setKey(event.code, down);
  }
  #setKey(code, down) {
    const type = code === 'Space' ? 'space' : code === 'TouchAttack' ? 'attack' :
      code === 'TouchDefense' ? 'defense' : null;
    const wasHeld = type && this.#held(type);
    if (code === 'Space' && down && !wasHeld && this.#stopToAim && this.#canPrepare()) {
      this.#preparing = true;
    }
    if (down) this.#keys.add(code); else this.#keys.delete(code);
    if (type && wasHeld && !this.#held(type)) {
      if (!this.#suppressed.has(type)) {
        // Capture direction at release, even if more key events arrive before the next frame.
        const button = type === 'space' && this.#held('defense') ? 'defense' : type;
        this.#released = { button, charge: this.charge, aim: this.#direction(this.preparing), planted: this.preparing };
        // Releasing overlapping hit buttons produces one swing.
        for (const other of Object.keys(this.#charges)) {
          if (this.#held(other)) this.#suppressed.add(other);
          this.#charges[other] = 0;
        }
      }
      this.#suppressed.delete(type);
      this.#charges[type] = 0;
      this.#preparing = false;
    }
  }
  #held(type) {
    return type === 'space' ? this.#keys.has('Space') : type === 'attack' ? this.#keys.has('TouchAttack') : this.#keys.has('TouchDefense');
  }
  #direction(aiming = false) {
    // Held movement keys become shot directions immediately when Space stops the player.
    const held = code => this.#keys.has(code);
    const x = Number(held('KeyD') || held('ArrowRight')) - Number(held('KeyA') || held('ArrowLeft')) + (aiming ? 0 : this.#virtual.x);
    const y = Number(held('KeyW') || held('ArrowUp')) - Number(held('KeyS') || held('ArrowDown')) - (aiming ? 0 : this.#virtual.y);
    return this.#view.vector(MathUtils.normalize(x, y));
  }
  #command(release, end) {
    return { type: release.button === 'space' ? ShotIntent.fromDirection(release.aim, end) : release.button,
      charge: release.charge, aim: { ...release.aim } };
  }
  poll(dt, end = -1) {
    if (!this.#enabled) return { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shot: null };
    for (const type of Object.keys(this.#charges)) if (this.#held(type) && !this.#suppressed.has(type)) this.#charges[type] = Math.min(1, this.#charges[type] + dt);
    const planted = this.preparing || Boolean(this.#released?.planted);
    const move = planted ? { x: 0, y: 0 } : this.#direction();
    const aim = this.#released?.planted ? { ...this.#released.aim } : this.#direction(this.preparing);
    const shot = this.#released ? this.#command(this.#released, end) : null; this.#released = null;
    return { move, aim, shot, ...(planted ? { planted: true } : {}) };
  }
  bindTouch(stick, buttons) {
    let pointer = null;
    const update = event => {
      const rect = stick.getBoundingClientRect();
      const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * 0.32);
      const y = (event.clientY - rect.top - rect.height / 2) / (rect.height * 0.32);
      this.#virtual = MathUtils.normalize(x, y);
      stick.style.setProperty('--stick-x', `${this.#virtual.x * 24}px`);
      stick.style.setProperty('--stick-y', `${this.#virtual.y * 24}px`);
    };
    stick.addEventListener('pointerdown', event => { if (!this.#enabled) return; pointer = event.pointerId; stick.setPointerCapture(pointer); update(event); });
    stick.addEventListener('pointermove', event => { if (event.pointerId === pointer) update(event); });
    const release = () => { pointer = null; this.#virtual = { x: 0, y: 0 }; stick.style.setProperty('--stick-x', '0px'); stick.style.setProperty('--stick-y', '0px'); };
    stick.addEventListener('pointerup', release); stick.addEventListener('pointercancel', release); stick.addEventListener('lostpointercapture', release);
    for (const [type, button] of Object.entries(buttons)) {
      const key = type === 'attack' ? 'TouchAttack' : 'TouchDefense';
      button.addEventListener('pointerdown', event => { if (!this.#enabled) return; event.preventDefault(); button.setPointerCapture(event.pointerId); this.#setKey(key, true); });
      button.addEventListener('pointerup', () => this.#setKey(key, false));
      button.addEventListener('pointercancel', () => { this.#keys.delete(key); this.#charges[type] = 0; this.#suppressed.delete(type); });
    }
  }
  reset() {
    this.#keys.clear(); this.#released = null; this.#charges = { space: 0, attack: 0, defense: 0 };
    this.#suppressed.clear(); this.#virtual = { x: 0, y: 0 }; this.#preparing = false;
    for (const listener of this.#resetListeners) listener();
  }
  dispose() { this.#abort.abort(); this.#resetListeners.clear(); }
}
