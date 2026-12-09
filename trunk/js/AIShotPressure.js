import MathUtils from './MathUtils.js';
import ShotContactError from './ShotContactError.js';
import AIProfile from './AIProfile.js';

/** Time, footwork and racket demands of the incoming stroke, shared by decisions and contact. */
export default class AIShotPressure {
  static PREPARATION_TIME = .28;
  static BLOCK_PRESSURE = .45;
  static LOB_PRESSURE = .76;
  static QUALITY_LOSS = .62;
  #shotId = null;
  #start = null;
  #velocity = null;
  #setupTime = 0;
  #maxSpeed = 4.4;
  #variation = 1;

  observe(player, ball, setupTime, maxSpeed = 4.4) {
    if (!ball.active) return;
    this.#maxSpeed = maxSpeed;
    this.#setupTime = setupTime;
    if (this.#shotId === ball.shotId) return;
    this.#shotId = ball.shotId;
    this.#start = { x: player.x, y: player.y };
    this.#velocity = { ...(player.velocity ?? { x: 0, y: 0 }) };
    const random = MathUtils.seeded(Math.imul(ball.shotId + 1, 73856093) ^ Math.imul(player.id + 1, 19349663));
    this.#variation = .94 + random() * .12;
  }

  evaluate(player, ball, difficulty = 'easy') {
    if (!ball.active || this.#shotId !== ball.shotId || !this.#start) return 0;
    const distance = MathUtils.distance(this.#start, ball);
    const dx = ball.x - this.#start.x, dy = ball.y - this.#start.y;
    // Moving away at contact costs time to brake and turn. Pace alone is less
    // threatening when a defender is already balanced behind the racket.
    const away = distance > .1 ? Math.max(0, -(this.#velocity.x * dx + this.#velocity.y * dy) / distance) : 0;
    const turnTime = away / this.#maxSpeed * .2;
    const travelTime = Math.max(0, distance - .9) / this.#maxSpeed;
    const preparation = ball.age - this.#setupTime - travelTime - turnTime;
    const rushed = MathUtils.clamp((AIShotPressure.PREPARATION_TIME - preparation) / .32, 0, 1);
    const velocity = ball.actualVelocity ?? ball.velocity;
    const pace = MathUtils.clamp((Math.hypot(velocity.x, velocity.y, velocity.z) - 7) / 11, 0, 1);
    const stretch = MathUtils.clamp((MathUtils.distance(player, ball) - .85) / .38, 0, 1);
    const speed = player.speed ?? Math.hypot(player.velocity?.x ?? 0, player.velocity?.y ?? 0);
    const running = MathUtils.clamp((speed - 1.4) / 3, 0, 1);
    const pressure = pace * (.22 + .55 * rushed + .23 * running) +
      .22 * rushed + .28 * stretch + .16 * running + turnTime;
    const demands = ShotContactError.demands(player, ball);
    return MathUtils.clamp(Math.max(pressure, demands.cramped, demands.fence) * this.#variation *
      AIProfile.forDifficulty(difficulty).pressureTolerance, 0, 1);
  }

  reset() { this.#shotId = null; this.#start = null; this.#velocity = null; }
}
