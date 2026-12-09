import AIProfile from './AIProfile.js';
import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';

/** Estimates velocity from visible positions within the current flight segment. */
export default class AIBallRead {
  #samples = [];
  #shotId = null;
  #difficulty = null;
  #segment = 0;
  #surface = null;
  #fenceKick = false;
  #angleError = 0;
  #ready = false;

  reset() {
    this.#samples = [];
    this.#shotId = null;
    this.#ready = false;
  }

  bounce(surface, deflected = false) {
    this.#samples = [];
    this.#segment++;
    this.#surface = surface;
    this.#fenceKick = surface === 'fence' && deflected;
    this.#ready = false;
  }

  observe(ball, difficulty) {
    if (!ball.active) {
      this.reset();
      return;
    }
    if (ball.shotId !== this.#shotId || difficulty !== this.#difficulty) {
      this.#samples = [];
      this.#shotId = ball.shotId;
      this.#difficulty = difficulty;
      this.#segment = 0;
      this.#surface = null;
      this.#fenceKick = false;
      this.#ready = false;
    }
    const position = ball.position, age = ball.age;
    if (age === this.#samples.at(-1)?.age) return;
    if (this.#samples.length === 0) {
      const random = MathUtils.seeded(Math.imul(ball.shotId + 1, 73856093) ^ Math.imul(this.#segment + 1, 19349663));
      this.#angleError = random() * 2 - 1;
    }
    const profile = AIProfile.forDifficulty(difficulty);
    const observation = this.#fenceKick ? profile.fenceReaction : this.#segment ? Math.min(profile.observation, .05) : profile.observation;
    while (this.#samples.length > 1 && age - this.#samples[1].age >= observation) this.#samples.shift();
    this.#samples.push({ ...position, age });
    const wasReady = this.#ready;
    this.#ready = age - this.#samples[0].age >= observation;
    return this.#ready && !wasReady;
  }

  forecast(ball, end, bounces, physics) {
    const profile = AIProfile.forDifficulty(this.#difficulty);
    const first = this.#samples[0], latest = this.#samples.at(-1);
    if (!this.#ready) return { path: [], shadeX: ball.x, readingBounce: this.#surface };

    const time = (latest.age - first.age) * ball.speed, drag = PhysicsWorld.DRAG;
    const gravitySpeed = PhysicsWorld.GRAVITY / drag;
    const correction = drag / Math.expm1(drag * time);
    const vx = (latest.x - first.x) * correction, vy = (latest.y - first.y) * correction;
    // Keep an early read consistent while allowing later observations to refine it.
    const angle = this.#angleError * profile.readAngle * MathUtils.clamp(1.25 - ball.age, .25, 1);
    const velocity = {
      x: vx * Math.cos(angle) - vy * Math.sin(angle),
      y: vy * Math.cos(angle) + vx * Math.sin(angle),
      z: (latest.z - first.z + gravitySpeed * time) * correction - gravitySpeed
    };
    const model = { position: ball.position, velocity, speed: ball.speed, spin: { top: 0, side: 0 } };
    const horizon = profile.horizon * MathUtils.lerp(.75, 1, MathUtils.clamp(ball.age / .6, 0, 1));
    const path = physics.predict(model, end, horizon, bounces, profile);
    return { path, velocity: { x: velocity.x * ball.speed, y: velocity.y * ball.speed },
      shadeX: model.position.x + velocity.x * ball.speed * .28 };
  }
}
