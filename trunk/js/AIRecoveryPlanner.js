import MathUtils from './MathUtils.js';

/** Teammates recover together according to the overhead opportunity they conceded. */
export default class AIRecoveryPlanner {
  static ATTACK_DEPTH = 3.6;
  static DEFENSE_DEPTH = 7.2;
  #plans = new Map();

  choose(path, opponents, ball, end, service = false) {
    if (!ball.active) return null;
    const previous = this.#plans.get(end);
    if (previous?.shotId === ball.shotId) return previous;
    let threat = 0;
    for (const point of path) {
      const depth = -point.y * end;
      if (depth < .5 || depth > 7 || point.z < 1.85 || point.z > 3.15 ||
        point.backGlassContacts > 0 || point.fenceContacts > 0 || (service && point.bounces === 0)) continue;
      for (const opponent of opponents) {
        const travel = Math.max(0, MathUtils.distance(opponent, point) - .85) / 4.25;
        const preparation = point.time - travel;
        const comfortable = MathUtils.clamp((preparation - .08) / .3, 0, 1);
        const forward = MathUtils.clamp((7 - depth) / 4, 0, 1);
        const high = MathUtils.clamp((point.z - 1.6) / .7, 0, 1);
        threat = Math.max(threat, comfortable * forward * high);
      }
    }
    // Assess once per stroke, so approaching opponents do not cause the team
    // to oscillate between advancing and retreating during the same flight.
    const random = MathUtils.seeded(Math.imul(ball.shotId + 1, 83492791));
    const depth = MathUtils.lerp(AIRecoveryPlanner.ATTACK_DEPTH, AIRecoveryPlanner.DEFENSE_DEPTH, threat) +
      (random() * 2 - 1) * .12;
    const plan = { shotId: ball.shotId, depth, threat };
    this.#plans.set(end, plan);
    return plan;
  }

  reset() { this.#plans.clear(); }
}
