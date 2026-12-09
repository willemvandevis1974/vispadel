import MathUtils from './MathUtils.js';
import ShotIntent from './ShotIntent.js';
import CourtView from './CourtView.js';

const STICK_AIM_RANGE = 0.32;
const STICK_MOVE_RANGE = 0.40;
const STICK_DEAD_ZONE = STICK_AIM_RANGE * 0.16;

export default class InputManager {
  #keys = new Set();
  #charges = { space: 0, attack: 0, defense: 0 };
  #suppressed = new Set();
  #released = null;
  #virtual = { x: 0, y: 0 };
  #touchMove = null;
  #abort = new AbortController();
  #onPause;
  #onInterrupt;
  #enabled = false;
  #canPrepare;
  #preparing = false;
  #touchPreparing = false;
  #releaseStick = () => {};
  #cancelTouchShots = () => {};
  #touchActive = () => false;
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
    window.addEventListener('orientationchange', () => this.reset(), options);
    globalThis.screen?.orientation?.addEventListener('change', () => this.reset(), options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.#onInterrupt(); } }, options);
  }
  set enabled(value) { this.#enabled = value; this.reset(); }
  get enabled() { return this.#enabled; }
  get preparing() { return this.#preparing && this.#canPrepare(); }
  get touchActive() { return this.#touchActive(); }
  onReset(listener) { this.#resetListeners.add(listener); return () => this.#resetListeners.delete(listener); }
  get charge() { return Math.max(...Object.values(this.#charges)); }
  get shotActive() { return Boolean(this.#released) || this.preview() !== null; }
  preview(end = -1) {
    const button = ['defense', 'space', 'attack'].find(type => this.#held(type) && !this.#suppressed.has(type));
    return button ? this.#command({ button, charge: this.charge, aim: this.#direction(this.preparing) }, end) : null;
  }
  #key(event, down) {
    if (down && (event.key === 'Escape' || event.code === 'Escape')) {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.repeat) { event.preventDefault(); return; }
      // Let the active modal handle Escape through its native cancel event.
      if (event.target.closest?.('dialog[open]')) return;
      event.preventDefault(); this.#onPause();
      return;
    }
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
    const supported = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'];
    if (!supported.includes(event.code) || !this.#enabled) return;
    event.preventDefault();
    this.#setKey(event.code, down);
  }
  #setKey(code, down, cancelled = false) {
    const type = code === 'Space' || code === 'TouchHit' ? 'space' : code === 'TouchAttack' ? 'attack' :
      code === 'TouchDefense' ? 'defense' : null;
    const wasHeld = type && this.#held(type);
    if ((code === 'Space' || code === 'TouchHit') && down && !wasHeld && this.#canPrepare()) {
      this.#preparing = true;
      this.#touchPreparing = code === 'TouchHit';
    }
    if (down) this.#keys.add(code); else this.#keys.delete(code);
    if (type && wasHeld && !this.#held(type)) {
      if (!cancelled && !this.#suppressed.has(type)) {
        // Capture direction at release, even if more key events arrive before the next frame.
        const button = type === 'space' && this.#held('defense') ? 'defense' : type;
        this.#releaseShot(button);
      }
      this.#suppressed.delete(type);
      this.#charges[type] = 0;
      this.#preparing = false;
      this.#touchPreparing = false;
    }
  }
  #releaseShot(button) {
    this.#released = { button, charge: this.charge, aim: this.#direction(this.preparing), planted: this.preparing };
    // One swing per press, including automatic serves and overlapping hit buttons.
    for (const type of Object.keys(this.#charges)) {
      if (this.#held(type)) this.#suppressed.add(type);
      this.#charges[type] = 0;
    }
    this.#preparing = false;
    this.#touchPreparing = false;
  }
  #held(type) {
    return type === 'space' ? this.#keys.has('Space') || this.#keys.has('TouchHit') : type === 'attack' ? this.#keys.has('TouchAttack') : this.#keys.has('TouchDefense');
  }
  #direction(aiming = false, stick = this.#virtual, view = this.#view) {
    // Held movement keys become shot directions immediately when Space stops the player.
    const held = code => this.#keys.has(code);
    const useStick = !aiming || this.#touchPreparing;
    const x = Number(held('KeyD') || held('ArrowRight')) - Number(held('KeyA') || held('ArrowLeft')) + (useStick ? stick.x : 0);
    const y = Number(held('KeyW') || held('ArrowUp')) - Number(held('KeyS') || held('ArrowDown')) - (useStick ? stick.y : 0);
    return view.vector(MathUtils.normalize(x, y));
  }
  #command(release, end) {
    return { type: release.button === 'space' ? ShotIntent.fromDirection(release.aim, end) : release.button,
      charge: release.charge, aim: { ...release.aim } };
  }
  poll(dt, end = -1, autoServe = false, movementView = null) {
    if (!this.#enabled) return { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shot: null };
    for (const type of Object.keys(this.#charges)) if (this.#held(type) && !this.#suppressed.has(type)) this.#charges[type] = Math.min(1, this.#charges[type] + dt);
    if (autoServe && this.charge >= 1) {
      const button = ['defense', 'space', 'attack'].find(type => this.#held(type) && !this.#suppressed.has(type));
      this.#releaseShot(button);
    }
    const planted = this.preparing || Boolean(this.#released?.planted);
    // The camera can track a ball behind us. Keep shot intent and aim in the net-facing frame.
    const move = planted ? { x: 0, y: 0 } : this.#direction(false, this.#touchMove ?? this.#virtual, movementView ?? this.#view);
    const aim = this.#released?.planted ? { ...this.#released.aim } : this.#direction(this.preparing);
    const shot = this.#released ? this.#command(this.#released, end) : null; this.#released = null;
    return { move, aim, shot, ...(planted ? { planted: true } : {}), ...(this.#touchMove ? { directMovement: true } : {}) };
  }
  bindTouch(stick, buttons, stickArea = stick) {
    let pointer = null;
    const bindingOptions = () => {
      const abort = new AbortController();
      this.#abort.signal.addEventListener('abort', () => abort.abort(), { once: true });
      return { signal: abort.signal };
    };
    const options = bindingOptions(), buttonPointers = new Map();
    const capture = (element, id) => element.setPointerCapture(id);
    const releaseCapture = (element, id) => {
      if (id !== null && element.hasPointerCapture?.(id)) element.releasePointerCapture(id);
    };
    const update = event => {
      const rect = stick.getBoundingClientRect();
      const x = (event.clientX - rect.left - rect.width / 2) / rect.width;
      const y = (event.clientY - rect.top - rect.height / 2) / rect.height;
      const length = Math.hypot(x, y);
      const direction = length ? { x: x / length, y: y / length } : { x: 0, y: 0 };
      const travel = range => MathUtils.clamp((length - STICK_DEAD_ZONE) / (range - STICK_DEAD_ZONE), 0, 1);
      const aim = travel(STICK_AIM_RANGE), move = travel(STICK_MOVE_RANGE);
      // Use more of the stick's travel for walking, with a gentler response near center.
      const speed = MathUtils.lerp(move, move ** 2, 0.4);
      this.#virtual = { x: direction.x * aim, y: direction.y * aim };
      this.#touchMove = { x: direction.x * speed, y: direction.y * speed };
      stick.style.setProperty('--stick-x', `${direction.x * move * 24}px`);
      stick.style.setProperty('--stick-y', `${direction.y * move * 24}px`);
    };
    const releaseStick = () => {
      const previous = pointer; pointer = null;
      this.#virtual = { x: 0, y: 0 };
      this.#touchMove = null;
      stick.style.setProperty('--stick-x', '0px'); stick.style.setProperty('--stick-y', '0px');
      releaseCapture(stickArea, previous);
    };
    stickArea.addEventListener('pointerdown', event => {
      if (!this.#enabled || pointer !== null) return;
      event.preventDefault(); pointer = event.pointerId; capture(stickArea, pointer); update(event);
    }, options);
    stickArea.addEventListener('pointermove', event => { if (pointer !== null && event.pointerId === pointer) update(event); }, options);
    stickArea.addEventListener('pointerup', event => { if (pointer !== null && event.pointerId === pointer) releaseStick(); }, options);
    for (const type of ['pointercancel', 'lostpointercapture']) stickArea.addEventListener(type, event => {
      if (pointer !== null && event.pointerId === pointer) this.reset();
    }, options);
    const endButton = (button, cancelled) => {
      const { id, key } = buttonPointers.get(button);
      buttonPointers.delete(button);
      this.#setKey(key, false, cancelled);
      releaseCapture(button, id);
    };
    for (const [type, button] of Object.entries(buttons)) {
      const key = type === 'hit' ? 'TouchHit' : type === 'attack' ? 'TouchAttack' : 'TouchDefense';
      const buttonOptions = bindingOptions();
      button.addEventListener('pointerdown', event => {
        if (!this.#enabled || button.disabled || buttonPointers.has(button)) return;
        event.preventDefault(); buttonPointers.set(button, { id: event.pointerId, key }); capture(button, event.pointerId); this.#setKey(key, true);
      }, buttonOptions);
      button.addEventListener('pointerup', event => {
        if (event.pointerId === buttonPointers.get(button)?.id) endButton(button, button.disabled);
      }, buttonOptions);
      for (const eventType of ['pointercancel', 'lostpointercapture']) button.addEventListener(eventType, event => {
        if (event.pointerId === buttonPointers.get(button)?.id) endButton(button, true);
      }, buttonOptions);
    }
    this.#touchActive = () => pointer !== null || buttonPointers.size > 0;
    this.#releaseStick = releaseStick;
    this.#cancelTouchShots = () => {
      for (const button of buttonPointers.keys()) endButton(button, true);
    };
  }
  cancelTouchShots() { this.#cancelTouchShots(); }
  reset({ preserveStick = false } = {}) {
    this.#keys.clear(); this.#released = null; this.#charges = { space: 0, attack: 0, defense: 0 };
    this.#suppressed.clear(); this.#preparing = false; this.#touchPreparing = false;
    if (!preserveStick) this.#releaseStick();
    this.cancelTouchShots();
    for (const listener of this.#resetListeners) listener();
  }
  dispose() { this.reset(); this.#abort.abort(); this.#resetListeners.clear(); }
}
