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
  constructor(view = new CourtView()) { this.#view = view; }
  get viewSign() { return this.#view.sign; }
  resize(width, height) { this.#width = width; this.#height = height; }
  update(ball, dt, landing, follow = true) {
    ball = { ...this.#view.vector(ball), z: ball.z };
    this.#landing = MathUtils.damp(this.#landing, landing ? 1 : 0, 3.5, dt);
    const layout = GameLayout.measure(this.#width, this.#height);
    const area = { x: MathUtils.lerp(layout.viewport.x, layout.welcome.x, this.#landing),
      y: layout.viewport.y, width: MathUtils.lerp(layout.viewport.width, layout.welcome.width, this.#landing),
      height: layout.viewport.height };
    this.#center.x = (area.x + area.width / 2) / this.#width;
    this.#center.y = (area.y + area.height / 2) / this.#height;
    const weight = follow && !landing ? 1 : 0;
    this.#focus.x = MathUtils.damp(this.#focus.x, MathUtils.clamp(ball.x, -5, 5) * 0.10 * weight, 2, dt);
    this.#focus.y = MathUtils.damp(this.#focus.y, MathUtils.clamp(ball.y, -10, 10) * 0.035 * weight, 2, dt);
    this.#focus.z = MathUtils.damp(this.#focus.z, Math.min(ball.z, 5) * 0.045 * weight, 2, dt);
    const availableWidth = area.width;
    const availableHeight = area.height;
    // Fit the actual projected enclosure, including its upper corners, at every aspect ratio.
    const points = [];
    for (const x of [-5.6, 5.6]) for (const y of [-10.6, 10.6]) for (const z of [0, 4.2]) points.push(this.#normalized(x, y, z));
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
    this.#scale = Math.min(availableWidth / spanX, availableHeight / spanY);
    this.#boundsCenter = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 };
    this.#pan.x = MathUtils.clamp(ball.x / 5, -1, 1) * Math.min(this.#width * .009, Math.max(0, area.width - spanX * this.#scale) * .1) * weight;
    this.#pan.y = MathUtils.clamp(ball.y / 10, -1, 1) * Math.min(this.#height * .005, Math.max(0, area.height - spanY * this.#scale) * .1) * weight;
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
