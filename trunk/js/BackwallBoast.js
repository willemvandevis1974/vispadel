import Court from './Court.js';
import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import ShotIntent from './ShotIntent.js';

/** A running, short-tap return through the glass when waiting will not work. */
export default class BackwallBoast {
  static WALL_DISTANCE = 3.5;
  static MAX_TAP_TIME = .25;
  static MIN_CHASE_SPEED = 1;
  static COMFORTABLE_REACH = 1;
  static MIN_CONTACT_HEIGHT = .22;
  static MAX_CONTACT_HEIGHT = 2.7;
  static BASE_POWER = .45;
  static SPEED_POWER = .45;
  static FULL_RUNNING_SPEED = 4.4;
  static #physics = new PhysicsWorld(new Court());

  static capture(player, ball, end) {
    return { x: player.x, y: player.y, speed: player.velocity.y * end, shotId: ball.shotId };
  }

  static power(player, ball, rules, command, end) {
    const approach = command.approach;
    if (!approach || command.type !== 'defense' || command.aim.y * end <= ShotIntent.DIRECTION_THRESHOLD ||
      command.charge > this.MAX_TAP_TIME || approach.speed < this.MIN_CHASE_SPEED ||
      approach.shotId !== ball.shotId || approach.y * end < Court.HALF_LENGTH - this.WALL_DISTANCE ||
      !ball.active || rules.result || rules.lastTeam === player.team || rules.bounces !== 1 || rules.wallRebound ||
      (rules.service && (!rules.landed || rules.receiver !== player.id)) ||
      ball.velocity.y * end <= 0 || (ball.y - approach.y) * end <= 0) return null;

    // Both height and downward speed affect how much of the glass rebound is
    // left before the second floor bounce. A slow ball can still return well.
    const path = this.#physics.predict(ball, end, 3.5, rules.bounces);
    const comfortableReturn = path.some(point => point.backGlassContacts > 0 &&
      point.z >= this.MIN_CONTACT_HEIGHT && point.z <= this.MAX_CONTACT_HEIGHT &&
      MathUtils.distance(approach, point) <= this.COMFORTABLE_REACH);
    if (comfortableReturn) return null;

    // Also covers a dying ball that would bounce twice before reaching glass.
    return this.BASE_POWER + this.SPEED_POWER * MathUtils.clamp(approach.speed / this.FULL_RUNNING_SPEED, 0, 1);
  }
}
