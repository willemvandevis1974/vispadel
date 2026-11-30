import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import WallReturnPlanner from './WallReturnPlanner.js';
import ShotIntent from './ShotIntent.js';
import Court from './Court.js';
import AIShotVariation from './AIShotVariation.js';

export default class ShotSelector {
  static SMASH_CHARGE = .42;
  static HIGH_CONTACT = 1.85;
  static MAX_CONTACT_HEIGHT = 3.15;
  static EASY_FINISH_DISTANCE_BONUS = 1;
  static EASY_OVERHEAD = Object.freeze({ contactHeight: 2, maxContactHeight: 4, lift: .55, waitTime: .22, flightFactor: .7 });
  static CLEAN_AIM = Object.freeze({ minQuality: .8, fullQuality: .95, bonus: .15 });
  static FENCE_AIM = Object.freeze({
    minQuality: .7, fullQuality: .9, minAim: .45, fullAim: Math.SQRT1_2,
    fullDistance: 3.5, maxDistance: 5, width: 4.2, depth: 2.5, pace: .825
  });
  static SMASH_FINISH = Object.freeze({
    netDistance: 2.2, contactHeight: 2.3, charge: .70, quality: .80,
    flightTime: .17, sideRiseTime: .36, backRiseTime: .55
  });
  static ASSISTANCE = Object.freeze({
    precise: { reach: 1.1, aimAssist: 0, error: 1 },
    balanced: { reach: 1.42, aimAssist: 0.45, error: 0.48 }
  });
  #random;
  #wallReturns = new WallReturnPlanner();
  #aiVariation;
  #seed;
  constructor(seed = 23) { this.#seed = seed; this.#random = MathUtils.seeded(seed); this.#aiVariation = new AIShotVariation(seed + 1471); }
  static contactQuality(player, ball) {
    return MathUtils.clamp(1 - Math.abs(MathUtils.distance(player, ball) - .72) * .6 - player.speed * .025, .3, 1);
  }
  static shotTuning(player, ball, seed = 23, difficulty = 'medium') {
    // Derive a separate stream from the incoming stroke. Previewing a shot never
    // consumes randomness, and bounces or rendering frames never reroll it.
    const random = MathUtils.seeded(seed ^ Math.imul((ball.shotId ?? 0) + 1, 73856093) ^ Math.imul((player.id ?? 0) + 1, 19349663));
    const vary = (value, spread) => value + (random() * 2 - 1) * spread;
    const finish = this.SMASH_FINISH, fence = this.FENCE_AIM;
    const easy = difficulty === 'easy' && player.controller?.kind !== 'ai';
    const distanceBonus = easy ? this.EASY_FINISH_DISTANCE_BONUS : 0;
    const tuning = {
      finish: { ...finish, netDistance: vary(finish.netDistance, .15) + distanceBonus, contactHeight: vary(finish.contactHeight, .08),
        charge: vary(finish.charge, .035), quality: vary(finish.quality, .03),
        flightTime: vary(finish.flightTime, .005), sideRiseTime: vary(finish.sideRiseTime, .01), backRiseTime: vary(finish.backRiseTime, .015),
        maxContactHeight: this.MAX_CONTACT_HEIGHT, lift: 0, waitTime: 0 },
      fence: { ...fence, minQuality: vary(fence.minQuality, .015), fullQuality: vary(fence.fullQuality, .015),
        minAim: vary(fence.minAim, .015), fullDistance: vary(fence.fullDistance, .12), maxDistance: vary(fence.maxDistance, .15),
        width: vary(fence.width, .07), depth: vary(fence.depth, .12), pace: vary(fence.pace, .025) }
    };
    if (easy) {
      const overhead = this.EASY_OVERHEAD;
      tuning.finish.contactHeight += overhead.contactHeight - finish.contactHeight;
      tuning.finish.flightTime *= overhead.flightFactor;
      tuning.finish.maxContactHeight = vary(overhead.maxContactHeight, .1);
      tuning.finish.lift = vary(overhead.lift, .025);
      tuning.finish.waitTime = vary(overhead.waitTime, .04);
    }
    return tuning;
  }
  static #canPrepareEasyFinish(player, ball, rules, command, end, settings) {
    return settings.waitTime > 0 && command.type === 'attack' && command.charge >= settings.charge &&
      !rules.wallRebound && rules.lastTeam !== player.team && Math.abs(player.y) <= settings.netDistance &&
      ball.y * end >= -.65 && (!rules.service || (rules.landed && rules.receiver === player.id));
  }
  static contactHeightLimit(player, ball, rules, command, end, seed = 23, difficulty = 'medium') {
    const settings = this.shotTuning(player, ball, seed, difficulty).finish;
    return this.#canPrepareEasyFinish(player, ball, rules, command, end, settings) ? settings.maxContactHeight : this.MAX_CONTACT_HEIGHT;
  }
  static finishStatus(player, ball, rules, command, end, seed = 23, difficulty = 'medium') {
    const finish = this.shotTuning(player, ball, seed, difficulty).finish;
    const qualified = command.type === 'attack' && !rules.wallRebound && Math.abs(player.y) <= finish.netDistance &&
        Math.abs(ball.y) <= finish.netDistance + .3 && ball.y * end >= -.65 &&
        ball.z >= finish.contactHeight && ball.z <= finish.maxContactHeight &&
        command.charge >= finish.charge && this.contactQuality(player, ball) >= finish.quality;
    const plan = qualified ? this.#planFinish(ball.position, command.aim, end, finish) : null;
    return { threshold: finish.charge, kind: Math.abs(command.aim.x) > .45 ? 'Por tres' : 'Por cuatro', ready: Boolean(plan), plan };
  }
  shouldWaitForFinish(player, ball, rules, pending, end, difficulty) {
    const settings = ShotSelector.shotTuning(player, ball, this.#seed, difficulty).finish;
    if (!ShotSelector.#canPrepareEasyFinish(player, ball, rules, pending, end, settings) ||
      ShotSelector.finishStatus(player, ball, rules, pending, end, this.#seed, difficulty).ready) return false;
    const remaining = Math.min(pending.life, settings.waitTime - (pending.age ?? 0));
    // Stay within the existing swing buffer and never predict through a bounce.
    for (let time = 1 / 120; time <= remaining; time += 1 / 60) {
      const future = PhysicsWorld.trajectory(ball.position, ball.velocity, time, ball.spin).position;
      if (future.z <= Court.BALL_RADIUS) break;
      const candidate = { ...future, position: future, shotId: ball.shotId };
      if (ShotSelector.finishStatus(player, candidate, rules, pending, end, this.#seed, difficulty).ready) return true;
    }
    return false;
  }
  choose(player, ball, rules, command, end, assistance = 'balanced', aiContext = {}) {
    const attack = command.type === 'attack', defense = command.type === 'defense', charge = command.charge;
    if (ShotIntent.isWallReturn(player, command, end)) {
      const wall = this.#wallReturns.plan(ball.position, end, charge, command.aim.x);
      return { name: 'Contrapared', velocity: wall.velocity, spin: { top: 0, side: 0 },
        quality: MathUtils.clamp(1 - Math.abs(MathUtils.distance(player, ball) - 0.72) * 0.6, 0.3, 1),
        target: wall.target, family: 'defense' };
    }
    const afterGlass = rules.wallRebound;
    const high = ball.z >= ShotSelector.HIGH_CONTACT;
    const half = rules.bounces === 1 && ball.bounceAge < 0.19 && ball.z < 0.65;
    let name, flight, spin = 0, sideSpin = 0, targetDepth;
    if (attack && high && afterGlass) { name = 'Bajada'; flight = 0.78; targetDepth = 6.8; spin = 2; }
    else if (high && attack && charge > ShotSelector.SMASH_CHARGE) { name = 'Smash'; flight = 0.56; targetDepth = 3.8; spin = 5; }
    else if (high && attack && charge > 0.24 && Math.abs(command.aim.x) > 0.65) { name = 'Rulo'; flight = 1.05; targetDepth = 4.3; spin = 5.5; sideSpin = command.aim.x * 3.5; }
    else if (high && attack && Math.abs(command.aim.x) > 0.38) { name = 'Víbora'; flight = 0.96; targetDepth = 7.5; spin = -1.5; sideSpin = command.aim.x * 4; }
    else if (high && defense && charge < 0.3 && Math.abs(command.aim.x) > 0.55) { name = 'Gancho'; flight = 1.35; targetDepth = 6.9; sideSpin = command.aim.x * 2.5; }
    else if (high && (!defense || charge < 0.32)) { name = 'Bandeja'; flight = 1.18; targetDepth = 7.1; spin = -2.5; }
    else if (defense && charge > 0.30) { name = 'Lob'; flight = 2.45; targetDepth = 8.2; spin = -0.5; }
    else if (defense && Math.abs(player.y) < 2.4 && afterGlass) { name = 'Dormilona'; flight = 1.08; targetDepth = .8; spin = -3.4; }
    else if (defense && Math.abs(player.y) < 2.4) { name = 'Dejada'; flight = 1.12; targetDepth = 1.1; spin = -3; }
    else if (defense && Math.abs(player.y) < 5.8) { name = 'Chiquita'; flight = 1.45; targetDepth = 1.9; spin = -2; }
    else if (half) { name = 'Half-volley'; flight = 1.42; targetDepth = 6.8; spin = -0.8; }
    else if (rules.bounces === 0) { name = 'Volley'; flight = attack ? 0.95 : defense ? 1.25 : 1.1; targetDepth = attack ? 7.0 : defense ? 3.2 : 6.2; spin = -1.5; }
    else { name = ball.x < player.x - 0.15 ? 'Backhand' : 'Forehand'; flight = attack ? 1.3 : defense ? 1.65 : 1.48; targetDepth = attack ? 7.9 : defense ? 6.4 : 7.1; spin = attack ? 1.8 : defense ? -1.2 : .4; }
    const quality = ShotSelector.contactQuality(player, ball);
    const tuning = ShotSelector.shotTuning(player, ball, this.#seed, aiContext.difficulty);
    const finish = name === 'Smash' ? ShotSelector.finishStatus(player, ball, rules, command, end, this.#seed, aiContext.difficulty) : null;
    if (finish?.ready) {
      return { name, ...finish.plan,
        quality, family: command.type, finish: Math.abs(command.aim.x) > .45 ? 'Por tres' : 'Por cuatro' };
    }
    const config = ShotSelector.ASSISTANCE[assistance];
    const timingError = (1 - quality) * config.error;
    const aimX = command.aim.x;
    // Reward a well-positioned, settled contact with a little more sideways aim.
    const cleanAim = ShotSelector.CLEAN_AIM;
    const aimBonus = cleanAim.bonus * MathUtils.clamp(
      (quality - cleanAim.minQuality) / (cleanAim.fullQuality - cleanAim.minQuality), 0, 1);
    let targetX = MathUtils.clamp(-ball.x * 0.48 + aimX * 3.5 * (1 + aimBonus), -4.45, 4.45);
    targetX += (this.#random() - 0.5) * timingError * 3.6;
    targetX = MathUtils.lerp(targetX, MathUtils.clamp(targetX, -3.95, 3.95), config.aimAssist);
    targetDepth += command.aim.y * -end * 0.85;
    // A wide landing alone still sends deep shots into the corner glass. From
    // good net position, deliberate sideways aim also opens a shorter angle
    // so the ball can bounce before reaching the mesh (the middle 6 metres).
    if (name !== 'Lob') {
      const fence = tuning.fence;
      const wide = MathUtils.clamp((Math.abs(aimX) - fence.minAim) / (fence.fullAim - fence.minAim), 0, 1);
      const contact = MathUtils.clamp((quality - fence.minQuality) / (fence.fullQuality - fence.minQuality), 0, 1);
      const position = MathUtils.clamp((fence.maxDistance - Math.abs(ball.y)) / (fence.maxDistance - fence.fullDistance), 0, 1);
      const angle = wide * contact * position;
      targetX = MathUtils.lerp(targetX, Math.sign(aimX) * fence.width, angle);
      targetDepth = MathUtils.lerp(targetDepth, Math.min(targetDepth, fence.depth), angle);
      if (attack) flight *= MathUtils.lerp(1, fence.pace, angle);
    }
    if (attack && !high) flight *= 1 - MathUtils.clamp(charge, 0, 1) * 0.14;
    if (!attack && !defense) flight *= 1 - MathUtils.clamp(charge, 0, 1) * 0.08;
    let target = { x: targetX, y: -end * MathUtils.clamp(targetDepth, 1, 9.3), z: 0.034 };
    if (player.controller?.kind === 'ai') {
      const varied = this.#aiVariation.vary(target, flight, { ...aiContext, name, player, end, quality });
      target = varied.target; flight = varied.flight;
    }
    // Guarantee ordinary shots have enough time to clear the net from low contact.
    // Precise mode still permits tape errors from stretching and rushed contact.
    let velocity;
    for (let i = 0; i < 12; i++) {
      velocity = PhysicsWorld.solve(ball.position, target, flight);
      const netTime = this.#netTime(ball.y, velocity.y);
      const net = PhysicsWorld.trajectory(ball.position, velocity, netTime).position;
      const clearance = name === 'Chiquita' ? 1.02 : 1.18;
      if (netTime < 0 || net.z >= clearance - timingError * 0.22) break;
      flight += 0.09;
    }
    velocity.z -= timingError * .55;
    return { name, velocity, spin: { top: spin, side: sideSpin }, quality, target, family: command.type };
  }
  #netTime(y, vy) {
    const ratio = 1 + PhysicsWorld.DRAG * y / vy;
    return ratio > 0 ? -Math.log(ratio) / PhysicsWorld.DRAG : -1;
  }
  static #planFinish(start, aim, end, settings) {
    const sideways = Math.abs(aim.x) > .45, axis = sideways ? 'x' : 'y';
    const exit = sideways ? { x: Math.sign(aim.x) * Court.HALF_WIDTH, y: -end * 5.55 } : { x: start.x, y: -end * Court.HALF_LENGTH };
    const integral = time => (1 - Math.exp(-PhysicsWorld.DRAG * time)) / PhysicsWorld.DRAG;
    // Find a legal steep bounce, then check the ordinary rebound can actually
    // clear the enclosure. Lower/deeper contacts need a steeper, faster smash.
    for (const scale of [1, .9, .8, .7, .6]) {
      const flight = settings.flightTime * scale;
      const rise = sideways ? settings.sideRiseTime : settings.backRiseTime;
      const before = integral(flight), after = PhysicsWorld.FLOOR_SPEED_RETENTION * Math.exp(-PhysicsWorld.DRAG * flight) * integral(rise);
      let low = Math.max(before / (before + after), (Math.abs(start.y) + .05) / (Math.abs(start.y) + Math.abs(exit.y))), high = .95;
      let target, velocity;
      for (let i = 0; i < 14; i++) {
        const fraction = (low + high) / 2;
        target = { x: MathUtils.lerp(start.x, exit.x, fraction), y: MathUtils.lerp(start.y, exit.y, fraction), z: .034 };
        velocity = PhysicsWorld.solve(start, target, flight);
        const ratio = 1 + PhysicsWorld.DRAG * start.y / velocity.y;
        const netTime = ratio > 0 ? -Math.log(ratio) / PhysicsWorld.DRAG : -1;
        const height = netTime > 0 ? PhysicsWorld.trajectory(start, velocity, netTime).position.z : Infinity;
        if (height < 1.02) low = fraction; else high = fraction;
      }
      const impact = PhysicsWorld.trajectory(start, velocity, flight).velocity;
      for (const fraction of (settings.lift > 0 ? [0, .25, .5, .75, 1] : [0])) {
        const lift = settings.lift * fraction;
        const rebound = PhysicsWorld.floorRebound(impact, { top: 5 * Math.exp(-flight * .8), lift });
        const ratio = 1 - PhysicsWorld.DRAG * (exit[axis] - target[axis]) / rebound[axis];
        if (ratio <= 0 || ratio >= 1) continue;
        const atWall = PhysicsWorld.trajectory(target, rebound, -Math.log(ratio) / PhysicsWorld.DRAG).position;
        if (atWall.z >= (sideways ? 3 : 4) + .2 && (!sideways || Math.abs(atWall.y) < 5.9)) {
          return { target, velocity, spin: { top: 5, side: 0, ...(lift > 0 ? { lift } : {}) } };
        }
      }
    }
    return null;
  }
}
