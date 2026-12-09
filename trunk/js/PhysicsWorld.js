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
  static floorRebound(velocity, spin) {
    const top = spin.top;
    const rebound = {
      x: velocity.x * this.FLOOR_SPEED_RETENTION,
      y: velocity.y * this.FLOOR_SPEED_RETENTION * (1 + MathUtils.clamp(top * .016, -.14, .08)),
      z: Math.abs(velocity.z) * MathUtils.clamp(.74 + top * .014, .64, .87)
    };
    // A powered topspin finish redirects some horizontal rebound energy upward.
    // It never adds energy, and ordinary strokes keep their existing rebound.
    const lift = MathUtils.clamp(spin.lift ?? 0, 0, .6);
    if (lift > 0) {
      const transferred = (rebound.x ** 2 + rebound.y ** 2) * lift;
      const retained = Math.sqrt(1 - lift);
      rebound.x *= retained; rebound.y *= retained;
      rebound.z = Math.sqrt(rebound.z ** 2 + transferred);
    }
    return rebound;
  }
  step(ball, rules, dt, outside = false) {
    // Speed changes only the ball's clock. Keep small collision steps even at 2x.
    const speed = ball.speed ?? 1;
    const steps = Math.max(1, Math.ceil(dt * speed * 120 - 1e-9));
    const elapsed = dt / steps, flight = elapsed * speed;
    // The point break passes null rules to continue the ball's motion silently.
    for (let i = 0; i < steps && !rules?.result; i++) {
      if (outside) this.#stepOutside(ball, flight, elapsed);
      else outside = this.#step(ball, rules, flight, elapsed);
    }
    return outside;
  }
  #stepOutside(ball, dt, elapsed) {
    if (ball.z <= Court.BALL_RADIUS) return;
    const { position, velocity } = PhysicsWorld.trajectory(ball.position, ball.velocity, dt, ball.spin);
    position.z = Math.max(Court.BALL_RADIUS, position.z);
    ball.advance(position, velocity, elapsed, dt);
  }
  #step(ball, rules, dt, elapsed) {
    if (rules && !ball.active) return false;
    const old = ball.position;
    const next = PhysicsWorld.trajectory(old, ball.velocity, dt, ball.spin);
    let p = next.position, v = next.velocity;
    let outside = false;
    // Each game tick is 1/120 s. Interpolate the crossing height, never use an end-of-tick height.
    if ((old.y < 0 && p.y >= 0) || (old.y > 0 && p.y <= 0)) {
      const t = -old.y / (p.y - old.y), z = old.z + (p.z - old.z) * t;
      const x = old.x + (p.x - old.x) * t;
      if (Math.abs(x) <= 5 && z <= this.#court.netHeight(x) + Court.BALL_RADIUS) {
        const contact = { x, y: 0, z };
        if (rules) {
          rules.net(contact);
          this.#onEvent('net', contact, Math.abs(v.y));
        }
        if (z > this.#court.netHeight(x) - 0.035) {
          // A tape clip may still fall into the correct service box: defer a let ruling.
          v.x *= 0.68; v.y *= 0.68; v.z = Math.max(0.35, v.z * 0.35);
        } else {
          p.y = Math.sign(old.y) * 0.06; v.y = -v.y * 0.12; v.z *= 0.35;
        }
      }
    }
    if (p.z <= Court.BALL_RADIUS && v.z < 0) {
      const impactSpeed = -v.z;
      const t = (old.z - Court.BALL_RADIUS) / (old.z - p.z);
      const x = old.x + (p.x - old.x) * t, y = old.y + (p.y - old.y) * t;
      rules?.floor(x, y);
      p.z = Court.BALL_RADIUS + (Court.BALL_RADIUS - p.z) * 0.72;
      v = PhysicsWorld.floorRebound(v, ball.spin);
      if (rules) this.#onEvent('bounce', { x, y, z: Court.BALL_RADIUS }, impactSpeed);
      ball.collide(p, v, true);
    }
    for (const axis of ['x', 'y']) {
      const limit = axis === 'x' ? 5 : 10;
      if (Math.abs(p[axis]) + Court.BALL_RADIUS < limit) continue;
      const wall = this.#court.wallAt(axis, p.y, p.z);
      const sign = Math.sign(p[axis]);
      const boundary = sign * (limit - Court.BALL_RADIUS);
      const fraction = MathUtils.clamp((boundary - old[axis]) / (p[axis] - old[axis]) || 0, 0, 1);
      const position = { x: MathUtils.lerp(old.x, p.x, fraction), y: MathUtils.lerp(old.y, p.y, fraction),
        z: MathUtils.lerp(old.z, p.z, fraction), [axis]: sign * limit };
      if (p.z > wall.height) {
        rules?.out({ axis, height: wall.height }, position);
        outside = true;
        break;
      }
      rules?.wall(p.x, p.y, wall.material, { position, axis, ...wall });
      p[axis] = sign * (2 * (limit - Court.BALL_RADIUS) - Math.abs(p[axis]));
      const impactSpeed = Math.abs(v[axis]);
      v[axis] = -sign * impactSpeed * (wall.material === 'glass' ? PhysicsWorld.GLASS_RESTITUTION : 0.53);
      v.z *= wall.material === 'glass' ? PhysicsWorld.GLASS_VERTICAL_RESTITUTION : 0.75;
      if (rules) {
        const deflected = wall.material === 'fence' && this.#fence.apply(v, axis);
        ball.recordRebound(wall.material, axis, deflected);
        this.#onEvent(wall.material, { ...p, axis, deflected }, impactSpeed);
      }
    }
    ball.advance(p, v, elapsed, dt);
    if (rules?.result) ball.stop();
    return outside;
  }
  predict(ball, end, maxTime = 3.4, initialBounces = 0, aiProfile = null) {
    // A detached simulation includes the same drag, floor, net and wall rebounds as actual play.
    let p = ball.position, v = ball.velocity, bounces = initialBounces;
    let backGlassContacts = 0, backGlassTime = 0, fenceContacts = 0, glassContacts = 0, wallBeforeLanding = false;
    let lift = ball.spin.lift ?? 0;
    const samples = [];
    const speed = ball.speed ?? 1;
    for (let time = 0.04; time <= maxTime * speed; time += 0.04) {
      const previous = p;
      ({ position: p, velocity: v } = PhysicsWorld.trajectory(p, v, 0.04, ball.spin));
      if (p.z < Court.BALL_RADIUS) {
        p.z = Court.BALL_RADIUS;
        v = PhysicsWorld.floorRebound(v, { top: ball.spin.top * Math.exp(-time * .8), lift }); lift = 0;
        if (++bounces > 1) break;
      }
      for (const axis of ['x', 'y']) {
        const limit = axis === 'x' ? 5 : 10;
        if (Math.abs(p[axis]) >= limit - Court.BALL_RADIUS) {
          const wall = this.#court.wallAt(axis, p.y, p.z);
          if (p.z > wall.height) return samples;
          if (aiProfile) {
            if (wall.material === 'fence') {
              if (fenceContacts > 0) return samples;
            } else {
              if (++glassContacts > aiProfile.glass) return samples;
              const straightBackGlass = axis === 'y' && Math.abs(v.x) <= Math.abs(v.y) * .32;
              if (aiProfile.straightGlassOnly && !straightBackGlass) return samples;
            }
          }
          if (bounces === 0 && (p.y * end > 0 || wall.material === 'fence')) wallBeforeLanding = true;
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
      if (p.y * end > 0.3) samples.push({ ...p, time: time / speed, bounces, backGlassContacts,
        backGlassTime: backGlassTime / speed, fenceContacts, wallBeforeLanding });
    }
    return samples;
  }
}
