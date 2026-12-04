import Court from './Court.js';
import MathUtils from './MathUtils.js';

/** Chooses a reachable racket contact, including deliberately waiting for the back glass. */
export default class InterceptionPlanner {
  static GLASS_SPEED = 7.5;
  static GLASS_SETTLE_TIME = .12;

  choose(players, path, ball, end) {
    let best = null, bestReachable = null;
    const incoming = ball.velocity.y * end > 0;
    const velocity = ball.actualVelocity ?? ball.velocity;
    const fast = Math.hypot(velocity.x, velocity.y) >= InterceptionPlanner.GLASS_SPEED;
    for (const player of players) {
      const ai = player.controller.kind === 'ai', laneSign = -end * player.lane;
      const coverage = ai ? path.filter(point => point.x * laneSign >= -.65) : path;
      const reachable = coverage.filter(point => point.z > .22 && point.z < 2.7 &&
        MathUtils.distance(player, this.#stance(player, point, end)) < point.time * 4.25 + .65);
      let sample = reachable[0];
      if (ai && incoming && (fast || player.controller.waitingForGlass)) {
        const lastTime = path.at(-1)?.time ?? 0;
        const rebound = reachable.find(point => point.backGlassContacts > 0 && point.bounces === 1 &&
          point.time >= point.backGlassTime + InterceptionPlanner.GLASS_SETTLE_TIME &&
          point.time + .08 <= lastTime && point.z >= .35 && point.z <= 2.4 && point.fenceContacts === 0);
        if (rebound) sample = rebound;
      }
      const canReach = Boolean(sample);
      if (!sample) sample = coverage.findLast(point => point.z < 2.7 && point.z > .1);
      if (!sample) continue;
      const cost = sample.time + MathUtils.distance(player, sample) * .1 + (sample.x * laneSign >= 0 ? 0 : .45);
      const plan = { chaser: player.id, intercept: sample, cost,
        waitForBackGlass: ai && canReach && sample.backGlassContacts > 0 };
      if (!best || cost < best.cost) best = plan;
      if (canReach && !sample.wallBeforeLanding && (!bestReachable || cost < bestReachable.cost)) bestReachable = plan;
    }
    return best && { ...best, bestReachable };
  }

  #stance(player, point, end) {
    if (player.controller.kind !== 'ai') return point;
    const bounds = Court.laneBounds(player.lane, end);
    let side = Math.sign(Court.laneCenter(player.lane, end) - point.x) || -end * player.lane;
    if (Math.abs(MathUtils.clamp(point.x + side * .72, bounds.min, bounds.max) - point.x) < .5) side *= -1;
    return { x: MathUtils.clamp(point.x + side * .72, bounds.min, bounds.max),
      y: MathUtils.clamp(point.y * end + .16, .65, 9.4) * end };
  }
}
