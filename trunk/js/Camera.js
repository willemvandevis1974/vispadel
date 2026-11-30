import MathUtils from './MathUtils.js';
import GameLayout from './GameLayout.js';
import CourtView from './CourtView.js';

export default class Camera {
  #width = 1; #height = 1;
  #focus = { x: 0, y: 0, z: 0 };
  #center = { x: 0.5, y: 0.56 };
  #scale = 1;
  #boundsCenter = { x: 0, y: 0 };
  #pan = { x: 0, y: 0 };
  #right = { x: 0.9487, y: 0.3162, z: 0 };
  #up = { x: -0.2052, y: 0.6156, z: 0.7609 };
  #forward = { x: -0.2406, y: 0.7219, z: -0.6489 };
  #eye = { x: 10, y: -30, z: 27 };
  #landing = 1;
  #view;
  #layoutOptions = {};
  #phone = false;
  #phonePortrait = false;
  constructor(view = new CourtView()) { this.#view = view; }
  get viewSign() { return this.#view.sign; }
  get phoneLayout() { return this.#phone; }
  resize(width, height, options = {}) { this.#width = width; this.#height = height; this.#layoutOptions = options; }
  update(ball, dt, landing) {
    ball = { ...this.#view.vector(ball), z: ball.z };
    this.#landing = MathUtils.damp(this.#landing, landing ? 1 : 0, 3.5, dt);
    const layout = GameLayout.measure(this.#width, this.#height, this.#layoutOptions);
    this.#setPhoneView(layout.phone, Boolean(layout.portrait));
    const area = { x: MathUtils.lerp(layout.viewport.x, layout.welcome.x, this.#landing),
      y: layout.viewport.y, width: MathUtils.lerp(layout.viewport.width, layout.welcome.width, this.#landing),
      height: layout.viewport.height };
    this.#center.x = (area.x + area.width / 2) / this.#width;
    this.#center.y = (area.y + area.height / 2) / this.#height;
    const weight = landing ? 0 : 1;
    this.#focus.x = MathUtils.damp(this.#focus.x, MathUtils.clamp(ball.x, -5, 5) * 0.10 * weight, 2, dt);
    this.#focus.y = MathUtils.damp(this.#focus.y, MathUtils.clamp(ball.y, -10, 10) * 0.035 * weight, 2, dt);
    this.#focus.z = MathUtils.damp(this.#focus.z, Math.min(ball.z, 5) * 0.045 * weight, 2, dt);
    const availableWidth = area.width;
    const availableHeight = area.height;
    // Fit the actual projected enclosure, including its upper corners, at every aspect ratio.
    const points = [];
    const halfWidth = layout.phone ? 5.12 : 5.6, halfLength = layout.phone ? 10.12 : 10.6;
    for (const x of [-halfWidth, halfWidth]) for (const y of [-halfLength, halfLength]) for (const z of [0, layout.phone ? 6.2 : 4.2]) points.push(this.#normalized(x, y, z));
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
    this.#scale = Math.min(availableWidth / spanX, availableHeight / spanY);
    this.#boundsCenter = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 };
    this.#pan.x = MathUtils.clamp(ball.x / 5, -1, 1) * Math.min(this.#width * .009, Math.max(0, area.width - spanX * this.#scale) * .1) * weight;
    this.#pan.y = MathUtils.clamp(ball.y / 10, -1, 1) * Math.min(this.#height * .005, Math.max(0, area.height - spanY * this.#scale) * .1) * weight;
  }
  #setPhoneView(phone, portrait) {
    if (phone === this.#phone && portrait === this.#phonePortrait) return;
    this.#phone = phone; this.#phonePortrait = portrait;
    if (phone) {
      // A near-central view gives a long court more room on a portrait screen.
      this.#eye = portrait ? { x: 0, y: -28, z: 44 } : { x: 2.5, y: -32, z: 30 };
      const horizontal = Math.hypot(this.#eye.x, this.#eye.y), length = Math.hypot(horizontal, this.#eye.z);
      this.#right = { x: -this.#eye.y / horizontal, y: this.#eye.x / horizontal, z: 0 };
      this.#forward = { x: -this.#eye.x / length, y: -this.#eye.y / length, z: -this.#eye.z / length };
      this.#up = { x: this.#right.y * this.#forward.z, y: -this.#right.x * this.#forward.z,
        z: this.#right.x * this.#forward.y - this.#right.y * this.#forward.x };
    } else {
      this.#eye = { x: 10, y: -30, z: 27 };
      this.#right = { x: .9487, y: .3162, z: 0 };
      this.#up = { x: -.2052, y: .6156, z: .7609 };
      this.#forward = { x: -.2406, y: .7219, z: -.6489 };
    }
  }
  #normalized(x, y, z) {
    x *= this.#view.sign; y *= this.#view.sign;
    const rel = { x: x - this.#eye.x - this.#focus.x, y: y - this.#eye.y - this.#focus.y, z: z - this.#eye.z - this.#focus.z };
    const depth = rel.x * this.#forward.x + rel.y * this.#forward.y + rel.z * this.#forward.z;
    return { x: (rel.x * this.#right.x + rel.y * this.#right.y) / depth,
      y: -(rel.x * this.#up.x + rel.y * this.#up.y + rel.z * this.#up.z) / depth, depth };
  }
  project(x, y, z = 0) {
    const p = this.#normalized(x, y, z);
    return { x: this.#width * this.#center.x + (p.x - this.#boundsCenter.x) * this.#scale + this.#pan.x,
      y: this.#height * this.#center.y + (p.y - this.#boundsCenter.y) * this.#scale + this.#pan.y, scale: this.#scale / p.depth, depth: p.depth };
  }
  get width() { return this.#width; } get height() { return this.#height; }
}
