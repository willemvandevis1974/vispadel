import Court from './Court.js';
import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import ShotIntent from './ShotIntent.js';

/** A deliberate crosscourt return through the nearby side glass. */
export default class SidewallBoast {
  static WALL_DISTANCE = .6;
  static MIN_OUTWARD_AIM = .65;
  static FULL_POWER_CHARGE = .5;
  static MIN_POWER = .4;
  static TARGET_WIDTH = Object.freeze({ min: 3.6, max: 4.2 });
  static TARGET_DEPTH = Object.freeze({ min: 2.5, max: 5 });
  static TRAJECTORIES = Object.freeze({ attack: 'Flat', neutral: 'Neutral', defense: 'Lob' });

  static plan(player, ball, rules, command, end) {
    // Routine AI placement aim must not turn a soft touch into a dying boast.
    if (player.controller?.kind === 'ai' && command.charge < this.FULL_POWER_CHARGE) return null;
    const side = Math.sign(ball.x), distance = Court.HALF_WIDTH - Math.abs(ball.x);
    if (!ball.active || rules.result || rules.lastTeam === player.team ||
      player.y * end < Court.SERVICE_LINE || ball.y * end < 6 ||
      distance < Court.BALL_RADIUS || distance > this.WALL_DISTANCE ||
      command.aim.x * side < this.MIN_OUTWARD_AIM ||
      (rules.service && (!rules.landed || rules.receiver !== player.id))) return null;

    const family = ShotIntent.fromDirection(command.aim, end);
    const charge = MathUtils.clamp(command.charge, 0, 1);
    const target = { x: -side * MathUtils.lerp(this.TARGET_WIDTH.min, this.TARGET_WIDTH.max, charge),
      y: -end * MathUtils.lerp(this.TARGET_DEPTH.min, this.TARGET_DEPTH.max, charge), z: Court.BALL_RADIUS + .001 };
    const flight = (family === 'defense' ? 2.65 : family === 'attack' ? 1.4 : 1.75) - charge * .25;
    const shot = this.#solve(ball.position, target, side, flight);
    // Keep the first contact on our glass, rather than the mesh nearer the net
    // or above the 3 m glass. Unsuitable high contacts keep ordinary selection.
    if (shot.wall.y * end < 6 || shot.wall.z <= Court.BALL_RADIUS || shot.wall.z >= 2.92) return null;

    // Solve the intended shape, then apply actual power. In particular, never
    // lengthen a weak shot's flight to rescue its net clearance.
    const power = this.MIN_POWER + (1 - this.MIN_POWER) * MathUtils.clamp(charge / this.FULL_POWER_CHARGE, 0, 1);
    const velocity = Object.fromEntries(Object.entries(shot.velocity).map(([axis, value]) => [axis, value * power]));
    return { name: 'Sidewall boast', velocity, target, wall: shot.wall, family,
      trajectory: this.TRAJECTORIES[family], spin: { top: 0, side: 0 } };
  }

  static opportunity(player, ball, rules, command, end, reach, maxWait) {
    if (!ball.active || rules.result || rules.lastTeam === player.team || player.y * end < Court.SERVICE_LINE ||
      ball.y * end < 6 || command.aim.x * Math.sign(ball.x) < this.MIN_OUTWARD_AIM ||
      (rules.service && (!rules.landed || rules.receiver !== player.id))) return null;
    const contact = candidate => candidate.z >= .12 && candidate.z <= 3.15 && MathUtils.distance(player, candidate) <= reach ?
      this.plan(player, candidate, rules, command, end) : null;
    const current = contact(ball);
    if (current) return { ...current, wait: 0 };
    // Outward aim can otherwise consume a buffered swing just before the ball
    // enters the gesture zone. Wait only within the ordinary swing buffer, for
    // a reachable contact on this incoming path, before any floor or wall hit.
    if (ball.velocity.x * Math.sign(ball.x) <= 0) return null;
    let position = ball.position, velocity = ball.velocity;
    const step = 1 / 120;
    for (let time = step; time <= maxWait + 1e-9; time += step) {
      ({ position, velocity } = PhysicsWorld.trajectory(position, velocity, step * (ball.speed ?? 1), ball.spin));
      if (position.z <= Court.BALL_RADIUS || Math.abs(position.x) >= Court.HALF_WIDTH - Court.BALL_RADIUS ||
        Math.abs(position.y) >= Court.HALF_LENGTH - Court.BALL_RADIUS) break;
      const shot = contact({ ...position, position, active: true });
      if (shot) return { ...shot, wait: time };
    }
    return null;
  }

  static #solve(start, target, side, afterTime) {
    const k = PhysicsWorld.DRAG, wallX = side * (Court.HALF_WIDTH - Court.BALL_RADIUS);
    const distance = Math.abs(wallX - start.x), restitution = PhysicsWorld.GLASS_RESTITUTION;
    const speedAtWall = Math.abs(wallX - target.x) * k / (restitution * (1 - Math.exp(-k * afterTime)));
    const speed = speedAtWall + k * distance;
    const wallTime = Math.log(speed / speedAtWall) / k, total = wallTime + afterTime;
    const vy = (target.y - start.y) * k / (1 - Math.exp(-k * total));
    const zero = PhysicsWorld.trajectory(start, { x: side * speed, y: vy, z: 0 }, wallTime);
    const wallVelocity = { ...zero.velocity, x: -side * speedAtWall * restitution,
      z: zero.velocity.z * PhysicsWorld.GLASS_VERTICAL_RESTITUTION };
    const zeroEnd = PhysicsWorld.trajectory(zero.position, wallVelocity, afterTime).position.z;
    const coefficient = (1 - Math.exp(-k * wallTime)) / k + PhysicsWorld.GLASS_VERTICAL_RESTITUTION *
      Math.exp(-k * wallTime) * (1 - Math.exp(-k * afterTime)) / k;
    const velocity = { x: side * speed, y: vy, z: (target.z - zeroEnd) / coefficient };
    return { velocity, wall: PhysicsWorld.trajectory(start, velocity, wallTime).position };
  }
}
