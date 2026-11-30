import Court from './Court.js';
import MathUtils from './MathUtils.js';
import FenceRebound from './FenceRebound.js';

export default class PhysicsWorld {
  static DRAG = 0.30;
  static GRAVITY = 7.8;
  static GLASS_RESTITUTION = 0.82;
  static GLASS_VERTICAL_RESTITUTION = 0.94;
  static FLOOR_SPEED_RETENTION = 0.88;
  #court;
  #onEvent;
  #fence;
  constructor(court, onEvent = () => {}, random = Math.random) {
    this.#court = court; this.#onEvent = onEvent; this.#fence = new FenceRebound(random);
  }
  static trajectory(position, velocity, dt, spin = 0) {
    const k = this.DRAG, g = this.GRAVITY;
    const sideSpin = typeof spin === 'number' ? 0 : spin.side;
    const decay = Math.exp(-k * dt), integral = (1 - decay) / k;
    return {
      position: { x: position.x + velocity.x * integral, y: position.y + velocity.y * integral,
        z: position.z + (velocity.z + g / k) * integral - g * dt / k },
      velocity: { x: velocity.x * decay + sideSpin * velocity.y * dt * 0.016,
        y: velocity.y * decay - sideSpin * velocity.x * dt * 0.016,
        z: (velocity.z + g / k) * decay - g / k }
    };
  }
  static solve(start, target, flightTime) {
    const k = this.DRAG, g = this.GRAVITY, integral = (1 - Math.exp(-k * flightTime)) / k;
    return { x: (target.x - start.x) / integral, y: (target.y - start.y) / integral,
      z: (target.z - start.z + g * flightTime / k) / integral - g / k };
  }
  step(ball, rules, dt) {
    if (!ball.active || rules.result) return;
    const old = ball.position;
    const next = PhysicsWorld.trajectory(old, ball.velocity, dt, ball.spin);
    let p = next.position, v = next.velocity;
    // Each game tick is 1/120 s. Interpolate the crossing height, never use an end-of-tick height.
    if ((old.y < 0 && p.y >= 0) || (old.y > 0 && p.y <= 0)) {
      const t = -old.y / (p.y - old.y), z = old.z + (p.z - old.z) * t;
      const x = old.x + (p.x - old.x) * t;
      if (Math.abs(x) <= 5 && z <= this.#court.netHeight(x) + Court.BALL_RADIUS) {
        rules.net();
        this.#onEvent('net', { x, y: 0, z });
        if (z > this.#court.netHeight(x) - 0.035) {
          // A tape clip may still fall into the correct service box: defer a let ruling.
          v.x *= 0.68; v.y *= 0.68; v.z = Math.max(0.35, v.z * 0.35);
        } else {
          p.y = Math.sign(old.y) * 0.06; v.y = -v.y * 0.12; v.z *= 0.35;
        }
      }
    }
    if (p.z <= Court.BALL_RADIUS && v.z < 0) {
      const t = (old.z - Court.BALL_RADIUS) / (old.z - p.z);
      const x = old.x + (p.x - old.x) * t, y = old.y + (p.y - old.y) * t;
      rules.floor(x, y);
      p.z = Court.BALL_RADIUS + (Court.BALL_RADIUS - p.z) * 0.72;
      v.z = -v.z * MathUtils.clamp(0.74 + ball.spin.top * 0.014, 0.64, 0.87); v.x *= PhysicsWorld.FLOOR_SPEED_RETENTION; v.y *= PhysicsWorld.FLOOR_SPEED_RETENTION;
      // Topspin grips forward; slice takes speed out of the rebound.
      v.y *= 1 + MathUtils.clamp(ball.spin.top * 0.016, -0.14, 0.08);
      this.#onEvent('bounce', { x, y, z: Court.BALL_RADIUS });
      ball.collide(p, v, true);
    }
    for (const axis of ['x', 'y']) {
      const limit = axis === 'x' ? 5 : 10;
      if (Math.abs(p[axis]) + Court.BALL_RADIUS < limit) continue;
      const wall = this.#court.wallAt(axis, p.y, p.z);
      if (p.z > wall.height) { rules.out({ axis, height: wall.height }); break; }
      rules.wall(p.x, p.y, wall.material);
      const sign = Math.sign(p[axis]);
      p[axis] = sign * (2 * (limit - Court.BALL_RADIUS) - Math.abs(p[axis]));
      v[axis] = -sign * Math.abs(v[axis]) * (wall.material === 'glass' ? PhysicsWorld.GLASS_RESTITUTION : 0.53);
      v.z *= wall.material === 'glass' ? PhysicsWorld.GLASS_VERTICAL_RESTITUTION : 0.75;
      const deflected = wall.material === 'fence' && this.#fence.apply(v, axis);
      this.#onEvent(wall.material, { ...p, axis, deflected });
    }
    ball.advance(p, v, dt);
    if (rules.result) ball.stop();
  }
  predict(ball, end, maxTime = 3.4, initialBounces = 0) {
    // A detached simulation includes the same drag, floor, net and wall rebounds as actual play.
    let p = ball.position, v = ball.velocity, bounces = initialBounces;
    let backGlassContacts = 0, backGlassTime = 0, fenceContacts = 0;
    const samples = [];
    for (let time = 0.04; time <= maxTime; time += 0.04) {
      const previous = p;
      ({ position: p, velocity: v } = PhysicsWorld.trajectory(p, v, 0.04, ball.spin));
      if (p.z < Court.BALL_RADIUS) {
        p.z = Court.BALL_RADIUS; v.z = Math.abs(v.z) * MathUtils.clamp(0.74 + ball.spin.top * Math.exp(-time * .8) * .014, .64, .87);
        v.x *= PhysicsWorld.FLOOR_SPEED_RETENTION; v.y *= PhysicsWorld.FLOOR_SPEED_RETENTION * (1 + MathUtils.clamp(ball.spin.top * Math.exp(-time * .8) * .016, -.14, .08));
        if (++bounces > 1) break;
      }
      for (const axis of ['x', 'y']) {
        const limit = axis === 'x' ? 5 : 10;
        if (Math.abs(p[axis]) >= limit - Court.BALL_RADIUS) {
          const wall = this.#court.wallAt(axis, p.y, p.z);
          if (p.z > wall.height) return samples;
          if (wall.material === 'glass' && axis === 'y' && bounces === 1 && p.y * end > 0) {
            backGlassContacts++; backGlassTime = time;
          }
          if (wall.material === 'fence') fenceContacts++;
          p[axis] = Math.sign(p[axis]) * (2 * (limit - Court.BALL_RADIUS) - Math.abs(p[axis]));
          v[axis] *= wall.material === 'glass' ? -PhysicsWorld.GLASS_RESTITUTION : -0.53;
          v.z *= wall.material === 'glass' ? PhysicsWorld.GLASS_VERTICAL_RESTITUTION : 0.75;
        }
      }
      if (previous.y * p.y < 0 && p.z < this.#court.netHeight(p.x)) { v.y *= -0.12; p.y = Math.sign(previous.y) * 0.06; }
      // Prediction uses the ordinary mesh rebound; kicks are sampled only on actual contact.
      if (p.y * end > 0.3) samples.push({ ...p, time, bounces, backGlassContacts, backGlassTime, fenceContacts });
    }
    return samples;
  }
}
