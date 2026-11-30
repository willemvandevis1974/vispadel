import Court from './Court.js';
import PhysicsWorld from './PhysicsWorld.js';
import MathUtils from './MathUtils.js';

/** Solves both legs of a back-glass return, including the energy lost on glass. */
export default class WallReturnPlanner {
  plan(start, end, charge, aimX) {
    const target = { x: MathUtils.clamp(-start.x * 0.3 + aimX * 2.5, -3.8, 3.8),
      y: -end * (5.3 + charge * 2.1), z: Court.BALL_RADIUS + 0.001 };
    const preferredTime = MathUtils.lerp(1.85, 1.12, MathUtils.clamp(charge, 0, 1));
    const candidates = Array.from({ length: 43 }, (_, i) => 0.8 + i * 0.04)
      .sort((a, b) => Math.abs(a - preferredTime) - Math.abs(b - preferredTime));
    let fallback;
    for (const time of candidates) {
      const shot = this.#solve(start, target, end, time);
      if (!fallback) fallback = shot;
      if (shot.wall.z > Court.BALL_RADIUS && shot.wall.z < 2.92 && shot.netHeight > 1.13) return shot;
    }
    // An impossible contact can still fault naturally; never teleport or lift the ball.
    return fallback;
  }
  #solve(start, target, end, afterTime) {
    const k = PhysicsWorld.DRAG, wallY = Court.HALF_LENGTH - Court.BALL_RADIUS;
    const restitution = PhysicsWorld.GLASS_RESTITUTION;
    const distance = Math.max(0.001, wallY - start.y * end);
    const afterDistance = wallY - target.y * end;
    const speedAtWall = afterDistance * k / (restitution * (1 - Math.exp(-k * afterTime)));
    const speed = speedAtWall + k * distance;
    const wallTime = Math.log(speed / speedAtWall) / k;
    const total = wallTime + afterTime;
    const vx = (target.x - start.x) * k / (1 - Math.exp(-k * total));
    const zero = PhysicsWorld.trajectory(start, { x: vx, y: end * speed, z: 0 }, wallTime);
    const wallVelocity = { ...zero.velocity, y: -end * speedAtWall * restitution,
      z: zero.velocity.z * PhysicsWorld.GLASS_VERTICAL_RESTITUTION };
    const zeroEnd = PhysicsWorld.trajectory(zero.position, wallVelocity, afterTime).position.z;
    const coefficient = (1 - Math.exp(-k * wallTime)) / k + PhysicsWorld.GLASS_VERTICAL_RESTITUTION *
      Math.exp(-k * wallTime) * (1 - Math.exp(-k * afterTime)) / k;
    const vz = (target.z - zeroEnd) / coefficient;
    const velocity = { x: vx, y: end * speed, z: vz };
    const atWall = PhysicsWorld.trajectory(start, velocity, wallTime);
    atWall.velocity.y *= -restitution;
    atWall.velocity.z *= PhysicsWorld.GLASS_VERTICAL_RESTITUTION;
    const ratio = 1 - k * wallY / Math.abs(atWall.velocity.y);
    const netTime = ratio > 0 ? -Math.log(ratio) / k : Infinity;
    const netHeight = Number.isFinite(netTime) ? PhysicsWorld.trajectory(atWall.position, atWall.velocity, netTime).position.z : -Infinity;
    return { velocity, target, wall: atWall.position, wallTime, netHeight, flightTime: total };
  }
}
