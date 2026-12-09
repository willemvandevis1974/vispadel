import Court from './Court.js';
import MathUtils from './MathUtils.js';
import ShotSelector from './ShotSelector.js';

/** Chooses between an overhead and a defensive reply to a lob. */
export default class AILobReturn {
  static DEEP_BOUNCE = 7.6;
  static OVERHEAD_DEPTH = 5.9;

  static canTakeOverhead(player, ball, end, variation = 0) {
    const depth = ball.y * end;
    const retreat = (player.velocity?.y ?? 0) * end;
    const inFront = (player.y - ball.y) * end;
    return depth <= this.OVERHEAD_DEPTH + .45 * variation && ball.z >= 2.05 - .08 * variation &&
      retreat <= 1.3 + .25 * variation && inFront >= -.25 - .12 * variation &&
      (player.speed ?? 0) <= 2.45 + .25 * variation;
  }

  static hasBajadaRoom(ball, end, variation = 0) {
    return ball.z >= 1.9 && ball.y * end < Court.HALF_LENGTH - (.94 - .12 * variation) &&
      Math.abs(ball.x) < Court.HALF_WIDTH - .8;
  }

  static shouldWait(player, ball, rules, end, plan) {
    if (!plan?.waitForLob) return false;
    if (rules.bounces === 0 && this.canTakeOverhead(player, ball, end)) return false;
    if (plan.bajadaAt > ball.age + .035) return true;
    return (ball.velocity?.y ?? 0) * end > 0 && (rules.bounces === 0 || plan.waitForBackGlass);
  }

  static choose(player, ball, rules, end, { charge, pressure, aim, variation, choice }) {
    const depth = ball.y * end;
    const glass = rules.wallRebound;
    const high = ball.z >= ShotSelector.HIGH_CONTACT;
    const quality = ShotSelector.contactQuality(player, ball, pressure);
    const speed = player.speed ?? 0;
    const retreat = (player.velocity?.y ?? 0) * end;
    if (glass && this.hasBajadaRoom(ball, end, variation) && retreat <= 2.2 &&
      quality >= .63 - .04 * variation && choice < .88) {
      // Only a wide-open rebound and a planted defender can produce the full-speed reply.
      if (depth < 8.5 && ball.z >= 2.05 && speed < 1.2 && quality >= .78 && choice < .55)
        return { type: 'attack', charge: Math.max(.25, charge), aim };
      const minimumFlight = 1.48 + .08 * variation + .045 * Math.max(0, retreat);
      return { type: 'attack', charge: .25, aim: { ...aim, y: end * .85 }, minimumFlight };
    }

    if (high && !glass && this.canTakeOverhead(player, ball, end, variation) && quality >= .71 - .05 * variation)
      return null;
    if (!high && !glass && depth < this.DEEP_BOUNCE) return null;
    const minimumFlight = MathUtils.lerp(1.37, 1.68, MathUtils.clamp((depth - 5) / 4, 0, 1)) + .07 * variation;
    // Alternate between resetting with a lob and giving the advancing pair a volley.
    const counterLob = (glass || !high) && choice > (depth > 8.6 ? .66 : .77);
    if (counterLob) return { type: 'defense', charge: .55 + .04 * variation, aim, minimumFlight };
    const touchAim = { ...aim, y: end * .6 };
    if (high) return { type: 'neutral', charge: .12, aim: touchAim, minimumFlight };
    if (glass && depth < 8.8 && ball.z >= .85 && quality >= .68 && retreat <= 1.3 && choice < .4)
      return { type: 'attack', charge: .13, aim: touchAim, minimumFlight };
    return { type: 'defense', charge: .1, aim: touchAim, minimumFlight };
  }
}
