import Court from './Court.js';
import MathUtils from './MathUtils.js';
import AIProfile from './AIProfile.js';
import Player from './Player.js';
import AILobReturn from './AILobReturn.js';

/** Chooses a reachable racket contact, including deliberately waiting for the back glass. */
export default class InterceptionPlanner {
  static GLASS_SPEED = 7.5;
  static GLASS_SETTLE_TIME = .12;

  choose(players, path, ball, end, readForPlayer = null, lob = false) {
    let best = null, bestReachable = null;
    for (const player of players) {
      const ai = player.controller.kind === 'ai', laneSign = -end * player.lane;
      const aiRead = ai ? readForPlayer?.(player) : null;
      const profile = AIProfile.forDifficulty(aiRead?.difficulty);
      const forecast = aiRead?.path ?? path;
      const coverage = ai ? forecast.filter(point => point.x * laneSign >= -.65) : forecast;
      const reachable = coverage.filter(point => point.z > .22 && point.z < 2.7 &&
        (ai ? this.#aiCanReach(player, point, end, profile.maxSpeed) :
          MathUtils.distance(player, point) < point.time * 4.25 + .65));
      let sample = reachable[0];
      const velocity = aiRead ? aiRead.velocity : ball.actualVelocity ?? ball.velocity;
      const incoming = velocity?.y * end > 0;
      const fast = incoming && Math.hypot(velocity.x, velocity.y) >= InterceptionPlanner.GLASS_SPEED;
      const bounce = lob && ai && incoming ? forecast.find(point => point.bounces === 1 && !point.wallBeforeLanding) : null;
      const deepLob = bounce && bounce.y * end >= AILobReturn.DEEP_BOUNCE;
      const overhead = deepLob && reachable.find(point => point.bounces === 0 && !point.wallBeforeLanding &&
        point.y * end < AILobReturn.OVERHEAD_DEPTH && point.z >= 2.05 && point.time > .15 &&
        this.#aiCanReach(player, { ...point, time: point.time - .15 }, end, profile.maxSpeed));
      const rebound = lob && ball.rebound;
      const offBackGlass = rebound?.material === 'glass' && rebound.axis === 'y' && velocity?.y * end < 0;
      const lastTime = forecast.at(-1)?.time ?? 0;
      // On a selected lob, leave enough flight to set up as the rebound comes clear of the glass.
      const bajada = ai && lob && !overhead && profile.bajadaSetup && player.controller.plansBajada?.(ball, profile.bajadaSetup) &&
        reachable.find(point => (offBackGlass || point.backGlassContacts > 0) && !point.wallBeforeLanding &&
          point.fenceContacts === 0 && point.time + .12 <= lastTime && AILobReturn.hasBajadaRoom(point, end, -.5));
      let waitForLob = false;
      if (bajada) {
        sample = bajada;
        waitForLob = true;
      } else if (ai && incoming && (fast || player.controller.waitingForGlass || deepLob)) {
        const glassContact = reachable.find(point => point.backGlassContacts > 0 && point.bounces === 1 &&
          point.time >= point.backGlassTime + InterceptionPlanner.GLASS_SETTLE_TIME &&
          point.time + .08 <= lastTime && point.z >= .35 && point.z <= 2.4 && point.fenceContacts === 0);
        if (overhead) sample = overhead;
        else if (glassContact) {
          sample = glassContact;
          waitForLob = lob;
        } else if (deepLob) {
          const bounced = reachable.find(point => point.bounces === 1 && !point.wallBeforeLanding && !point.backGlassContacts);
          if (bounced) {
            sample = bounced;
            waitForLob = true;
          }
        }
      }
      const canReach = Boolean(sample);
      if (!sample) sample = coverage.findLast(point => point.z < 2.7 && point.z > .1);
      if (!sample) continue;
      const cost = sample.time + MathUtils.distance(player, sample) * .1 + (sample.x * laneSign >= 0 ? 0 : .45);
      const plan = { chaser: player.id, intercept: sample, cost,
        waitForBackGlass: ai && canReach && sample.backGlassContacts > 0, waitForLob,
        bajadaAt: bajada ? ball.age + bajada.time : null };
      if (!best || cost < best.cost) best = plan;
      if (canReach && !sample.wallBeforeLanding && (!bestReachable || cost < bestReachable.cost)) bestReachable = plan;
    }
    const chase = readForPlayer && players.every(player => player.controller.kind === 'ai') ? bestReachable ?? best : best;
    return chase && { ...chase, bestReachable };
  }

  #aiCanReach(player, point, end, maxSpeed) {
    const time = point.time;
    const drift = -Math.expm1(-Player.MOVE_RESPONSE * time) / Player.MOVE_RESPONSE;
    const velocity = player.velocity ?? { x: 0, y: 0 };
    const stance = this.#stance(player, point, end);
    // At full input, damping carries some current velocity into the approach.
    // Moving away shifts the reachable area away from the contact.
    const x = stance.x - player.x - velocity.x * drift;
    const y = stance.y - player.y - velocity.y * drift;
    return Math.hypot(x, y) < maxSpeed * (time - drift) + .65;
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
