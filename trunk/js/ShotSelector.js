import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import WallReturnPlanner from './WallReturnPlanner.js';
import BackwallBoast from './BackwallBoast.js';
import SidewallBoast from './SidewallBoast.js';
import Court from './Court.js';
import AIShotVariation from './AIShotVariation.js';
import AIShotPressure from './AIShotPressure.js';
import AIProfile from './AIProfile.js';
import ShotContactError from './ShotContactError.js';

export default class ShotSelector {
  static SMASH_CHARGE = .42;
  static RULO = Object.freeze({ charge: .24, minAim: .65, fullDistance: 5.5, maxDistance: 7,
    flight: .75, width: 4.5, depth: 3.6, sideSpinRoom: 2.5 });
  static HIGH_CONTACT = 1.85;
  static MAX_CONTACT_HEIGHT = 3.15;
  static CONTROLLED_FINISH_DISTANCE_BONUS = 1;
  static EASY_OVERHEAD = Object.freeze({ contactHeight: 2, maxContactHeight: 4, lift: .55, waitTime: .22, flightFactor: .7 });
  static CLEAN_AIM = Object.freeze({ minQuality: .8, fullQuality: .95, bonus: .15 });
  static WIDE_AIM = Object.freeze({ minInput: .85, reach: 4.6, minQuality: .60, fullQuality: .78 });
  static LOB_AIM = Object.freeze({ fullAim: Math.SQRT1_2 });
  static LOB_POWER = Object.freeze({ controlledCharge: .6, fullRange: 18.7 });
  static DEFENSE_TOUCH = Object.freeze({ shortDepth: 1.9, fullCharge: .3 });
  static VOLLEY_PACE = Object.freeze({
    flightFactor: .67, netClearance: 1.02, fullNetDistance: 2.5, maxNetDistance: 4.5, fullTravel: 6, maxTravel: 10
  });
  static FENCE_AIM = Object.freeze({
    minQuality: .7, fullQuality: .9, minAim: .45, fullAim: Math.SQRT1_2,
    fullDistance: 3.5, maxDistance: 5, width: 4.2, depth: 2.5, pace: .825
  });
  static SMASH_FINISH = Object.freeze({
    netDistance: 2.2, contactHeight: 2.3, charge: .70, quality: .80,
    flightTime: .17, sideRiseTime: .36, backRiseTime: .55, sideAim: .45, backExitOffset: 1.5
  });
  static ASSISTANCE = Object.freeze({
    precise: { reach: 1.1, aimAssist: 0, error: 1, swingBuffer: .08 },
    // Temporarily disable inward aim correction (previously .45).
    balanced: { reach: 1.42, aimAssist: 0, error: 0.48, swingBuffer: .20 }
  });
  #random;
  #wallReturns = new WallReturnPlanner();
  #aiVariation;
  #seed;
  constructor(seed = 23) { this.#seed = seed; this.#random = MathUtils.seeded(seed); this.#aiVariation = new AIShotVariation(seed + 1471); }
  static ruloIntent(command) {
    return command.type === 'attack' && command.charge > this.RULO.charge && command.charge <= this.SMASH_CHARGE &&
      Math.abs(command.aim.x) > this.RULO.minAim;
  }
  static contactQuality(player, ball, pressure = 0) {
    const quality = MathUtils.clamp(1 - Math.abs(MathUtils.distance(player, ball) - .72) * .6 - player.speed * .025, .3, 1);
    return MathUtils.clamp(quality * (1 - pressure * AIShotPressure.QUALITY_LOSS), .2, 1);
  }
  static sidewallStatus(player, ball, rules, command, end, assistance = 'balanced', swingBuffer = this.ASSISTANCE[assistance].swingBuffer) {
    const config = this.ASSISTANCE[assistance];
    const wait = player.controller?.kind === 'ai' ? 0 : Math.min(command.life ?? swingBuffer, swingBuffer);
    return SidewallBoast.opportunity(player, ball, rules, command, end, config.reach, Math.max(0, wait));
  }
  static shotTuning(player, ball, seed = 23, difficulty = 'medium') {
    // Derive a separate stream from the incoming stroke. Previewing a shot never
    // consumes randomness, and bounces or rendering frames never reroll it.
    const random = MathUtils.seeded(seed ^ Math.imul((ball.shotId ?? 0) + 1, 73856093) ^ Math.imul((player.id ?? 0) + 1, 19349663));
    const vary = (value, spread) => value + (random() * 2 - 1) * spread;
    const finish = this.SMASH_FINISH, fence = this.FENCE_AIM;
    const controlled = player.controller?.kind !== 'ai';
    const easy = difficulty === 'easy' && controlled;
    const distanceBonus = controlled ? this.CONTROLLED_FINISH_DISTANCE_BONUS : 0;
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
    const sideways = Math.abs(command.aim.x) > finish.sideAim;
    const plan = qualified ? this.#planFinish(ball.position, command.aim.x, end, finish, sideways) : null;
    return { threshold: finish.charge, kind: sideways ? 'Por tres' : 'Por cuatro', ready: Boolean(plan), plan };
  }
  shouldWaitForFinish(player, ball, rules, pending, end, difficulty) {
    const settings = ShotSelector.shotTuning(player, ball, this.#seed, difficulty).finish;
    if (!ShotSelector.#canPrepareEasyFinish(player, ball, rules, pending, end, settings) ||
      ShotSelector.finishStatus(player, ball, rules, pending, end, this.#seed, difficulty).ready) return false;
    const remaining = Math.min(pending.life, settings.waitTime - (pending.age ?? 0));
    // Stay within the existing swing buffer and never predict through a bounce.
    for (let time = 1 / 120; time <= remaining; time += 1 / 60) {
      const future = PhysicsWorld.trajectory(ball.position, ball.velocity, time * (ball.speed ?? 1), ball.spin).position;
      if (future.z <= Court.BALL_RADIUS) break;
      const candidate = { ...future, position: future, shotId: ball.shotId };
      if (ShotSelector.finishStatus(player, candidate, rules, pending, end, this.#seed, difficulty).ready) return true;
    }
    return false;
  }
  /** Pure stroke selection shared by live contact and the aiming preview. */
  static stroke(player, ball, rules, command, pressure = 0) {
    const attack = command.type === 'attack', defense = command.type === 'defense', charge = command.charge;
    const afterGlass = rules.wallRebound;
    const high = ball.z >= ShotSelector.HIGH_CONTACT;
    const half = rules.bounces === 1 && ball.bounceAge < 0.19 && ball.z < 0.65;
    let name, flight, spin = 0, sideSpin = 0, targetDepth;
    if (pressure > AIShotPressure.LOB_PRESSURE) { name = 'Lob'; flight = 2.05; targetDepth = 5.8; spin = -.5; }
    else if (pressure > AIShotPressure.BLOCK_PRESSURE) { name = 'Block'; flight = 1.3 + pressure * .18; targetDepth = 5.1 - pressure * 1.1; spin = -.5; }
    else if (attack && high && afterGlass) { name = 'Bajada'; flight = 0.78; targetDepth = 6.8; spin = 2; }
    else if (high && attack && charge > ShotSelector.SMASH_CHARGE) { name = 'Smash'; flight = 0.56; targetDepth = 3.8; spin = 5; }
    else if (high && ShotSelector.ruloIntent(command)) { name = 'Rulo'; flight = ShotSelector.RULO.flight; targetDepth = 4.3; spin = 5.5; sideSpin = command.aim.x * 3.5; }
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
    return { name, flight, spin, sideSpin, targetDepth };
  }
  choose(player, ball, rules, command, end, assistance = 'balanced', aiContext = {}) {
    return this.#plan(player, ball, rules, command, end, assistance, aiContext, false);
  }
  previewAI(player, ball, rules, command, end, difficulty) {
    return this.#plan(player, ball, rules, command, end, 'balanced', { difficulty }, true);
  }
  #plan(player, ball, rules, command, end, assistance, aiContext, preview) {
    const ai = player.controller?.kind === 'ai';
    const profile = ai ? AIProfile.forDifficulty(aiContext.difficulty) : null;
    const pressure = ai ?
      (player.controller.contactPressure?.(player, ball, rules, aiContext.difficulty) ?? 0) : 0;
    // Reassess at actual racket contact: a buffered swing can arrive later and
    // better prepared than when it was requested, or become a desperate reach.
    if (pressure > AIShotPressure.BLOCK_PRESSURE) command = { ...command, type: 'defense', charge: pressure > AIShotPressure.LOB_PRESSURE ? .55 : .1 };
    if (profile && command.type === 'attack' && command.charge > profile.attackCharge)
      command = { ...command, charge: profile.attackCharge };
    const quality = ShotSelector.contactQuality(player, ball, pressure);
    const contactPressure = ai ?
      (player.controller.contactPressure?.(player, ball, rules, 'easy') ?? 0) : 0;
    const finishContact = (shot, power = command.charge) => {
      if (preview) return shot;
      const contact = ShotContactError.apply(shot.velocity, { player, ball, rules, command, pressure: contactPressure,
        difficulty: aiContext.difficulty, assistance: ShotSelector.ASSISTANCE[assistance].error, seed: this.#seed });
      return { ...shot, power, velocity: contact.velocity, contactError: contact.error, returnDifficulty: contact.severity };
    };
    const attack = command.type === 'attack', defense = command.type === 'defense', charge = command.charge;
    const sidewall = SidewallBoast.plan(player, ball, rules, command, end);
    if (sidewall) return finishContact({ ...sidewall, quality });
    const boastPower = BackwallBoast.power(player, ball, rules, command, end);
    if (boastPower !== null) {
      const wall = this.#wallReturns.plan(ball.position, end, boastPower, command.aim.x);
      return finishContact({ name: 'Contrapared', velocity: wall.velocity, spin: { top: 0, side: 0 },
        quality: pressure > 0 ? quality : MathUtils.clamp(1 - Math.abs(MathUtils.distance(player, ball) - 0.72) * 0.6, 0.3, 1),
        target: wall.target, family: 'defense' }, boastPower);
    }
    const high = ball.z >= ShotSelector.HIGH_CONTACT;
    let { name, flight, spin, sideSpin, targetDepth } = ShotSelector.stroke(player, ball, rules, command, pressure);
    const tuning = ShotSelector.shotTuning(player, ball, this.#seed, aiContext.difficulty);
    const finish = name === 'Smash' && quality >= tuning.finish.quality ?
      ShotSelector.finishStatus(player, ball, rules, command, end, this.#seed, aiContext.difficulty) : null;
    if (finish?.ready) {
      return finishContact({ name, ...finish.plan,
        quality, family: command.type, finish: finish.kind });
    }
    const config = ShotSelector.ASSISTANCE[assistance];
    const timingError = (1 - quality) * config.error;
    const aimX = command.aim.x;
    // Reward a well-positioned, settled contact with a little more sideways aim.
    const cleanAim = ShotSelector.CLEAN_AIM;
    const cleanContact = MathUtils.clamp(
      (quality - cleanAim.minQuality) / (cleanAim.fullQuality - cleanAim.minQuality), 0, 1);
    // A lob needs backward aim as well as sideways aim. A full diagonal has
    // only 0.707 sideways input; let that gesture use the full lateral range.
    const lateralInput = name === 'Lob' ? MathUtils.clamp(aimX / ShotSelector.LOB_AIM.fullAim, -1, 1) : aimX;
    let lateralAim = MathUtils.clamp(lateralInput * 3.5 * (1 + cleanAim.bonus * cleanContact), -4.45, 4.45);
    // Keep deliberate sideways aim available on ordinary playable contacts.
    // The usual timing and mishit penalties still apply to stretched shots.
    const wide = ShotSelector.WIDE_AIM;
    const wideInput = MathUtils.clamp((Math.abs(aimX) - wide.minInput) / (1 - wide.minInput), 0, 1);
    const wideContact = MathUtils.clamp((quality - wide.minQuality) / (wide.fullQuality - wide.minQuality), 0, 1);
    const wideAim = name === 'Lob' ? 0 : wideInput * (!ai && !attack && !defense ? wideContact : cleanContact);
    lateralAim = MathUtils.lerp(lateralAim, Math.sign(aimX) * wide.reach, wideAim);
    if (!preview) lateralAim += (this.#random() - 0.5) * timingError * 3.6;
    lateralAim = MathUtils.lerp(lateralAim, MathUtils.clamp(lateralAim, -3.95, 3.95), config.aimAssist);
    if (name === 'Lob') {
      const power = ShotSelector.LOB_POWER;
      const extraPower = MathUtils.clamp((charge - power.controlledCharge) / (1 - power.controlledCharge), 0, 1);
      // Full power carries a fixed distance from contact, so stepping forward
      // can send a lob long. Keep the existing placement at controlled charge.
      const fullDepth = power.fullRange - ball.y * end;
      targetDepth = MathUtils.lerp(targetDepth, fullDepth, extraPower);
    } else if (defense && pressure <= AIShotPressure.BLOCK_PRESSURE) {
      const touch = ShotSelector.DEFENSE_TOUCH;
      // A light defensive tap can land short even from the back court. Keep
      // existing drop shots short and recover the stroke's depth with charge.
      targetDepth = MathUtils.lerp(Math.min(targetDepth, touch.shortDepth), targetDepth,
        MathUtils.clamp(charge / touch.fullCharge, 0, 1));
    }
    targetDepth += command.aim.y * -end * 0.85;
    // A wide landing alone still sends deep shots into the corner glass. From
    // good net position, deliberate sideways aim also opens a shorter angle
    // so the ball can bounce before reaching the mesh (the middle 6 metres).
    if (name !== 'Lob') {
      const fence = tuning.fence;
      const wide = MathUtils.clamp((Math.abs(aimX) - fence.minAim) / (fence.fullAim - fence.minAim), 0, 1);
      const contact = name === 'Rulo' && !ai ? wideContact :
        MathUtils.clamp((quality - fence.minQuality) / (fence.fullQuality - fence.minQuality), 0, 1);
      // Give a Rulo enough penetration to clear the net on a quicker flight,
      // then reach the mesh soon after bouncing instead of hanging for a volley.
      const range = name === 'Rulo' ? ShotSelector.RULO : fence;
      const position = MathUtils.clamp((range.maxDistance - Math.abs(ball.y)) / (range.maxDistance - range.fullDistance), 0, 1);
      const angle = wide * contact * position;
      const width = fence.width + (name === 'Rulo' ? range.width - ShotSelector.FENCE_AIM.width : 0);
      const depth = fence.depth + (name === 'Rulo' ? range.depth - ShotSelector.FENCE_AIM.depth : 0);
      lateralAim = MathUtils.lerp(lateralAim, Math.sign(aimX) * width, angle);
      targetDepth = MathUtils.lerp(targetDepth, Math.min(targetDepth, depth), angle);
      if (attack && name !== 'Rulo') flight *= MathUtils.lerp(1, fence.pace, angle);
    }
    if (attack && !high) flight *= 1 - MathUtils.clamp(charge, 0, 1) * 0.14;
    if (!attack && !defense) flight *= 1 - MathUtils.clamp(charge, 0, 1) * 0.08;
    // Aim from the contact line toward the chosen sideline. Scale by the room
    // on that side so assistance and fence cuts cannot pull outward aim inward,
    // while the first bounce remains inside the wall even from a wide contact.
    const sideLimit = Court.HALF_WIDTH - Court.BALL_RADIUS;
    const sideRoom = sideLimit - Math.sign(lateralAim) * ball.x;
    const targetX = ball.x + lateralAim / sideLimit * sideRoom;
    // Leave room for the curve when a Rulo starts close to the aimed sideline.
    if (name === 'Rulo') sideSpin *= MathUtils.clamp(sideRoom / ShotSelector.RULO.sideSpinRoom, 0, 1);
    let target = { x: targetX, y: -end * MathUtils.clamp(targetDepth, 1, name === 'Lob' ? Infinity : 9.3), z: 0.034 };
    if (ai && !preview) {
      const varied = this.#aiVariation.vary(target, flight, { ...aiContext, name, player, end, quality, pressure, wideAim });
      target = varied.target; flight = varied.flight;
    }
    if (attack && profile) {
      const firmSwing = MathUtils.clamp((charge - .15) / .50, 0, 1);
      flight /= MathUtils.lerp(1, profile.attackPace, firmSwing);
    }
    if (ai && command.minimumFlight) flight = Math.max(flight, command.minimumFlight);
    // Choose a sensible intended arc. Actual contact errors are applied below,
    // after this solver, so a mishit can hit the net or enclosure naturally.
    let velocity;
    const clearance = (name === 'Chiquita' ? 1.02 : 1.18) - timingError * .22;
    const liftLoss = timingError * .55;
    for (let i = 0; i < 12; i++) {
      velocity = PhysicsWorld.solve(ball.position, target, flight);
      const netTime = this.#netTime(ball.y, velocity.y);
      const net = PhysicsWorld.trajectory(ball.position, velocity, netTime).position;
      if (netTime < 0 || net.z >= clearance) break;
      flight += 0.09;
    }
    if (name === 'Volley') {
      const pace = ShotSelector.VOLLEY_PACE;
      const nearNet = MathUtils.clamp((pace.maxNetDistance - Math.abs(ball.y)) /
        (pace.maxNetDistance - pace.fullNetDistance), 0, 1);
      const short = MathUtils.clamp((pace.maxTravel - MathUtils.distance(ball, target)) /
        (pace.maxTravel - pace.fullTravel), 0, 1);
      const boost = nearNet * short;
      const quicker = flight * MathUtils.lerp(1, pace.flightFactor, boost);
      if (quicker < flight) {
        // Keep the landing and use more of the space above the tape. Check
        // clearance after the lift loss from imperfect timing.
        const volleyClearance = MathUtils.lerp(clearance, pace.netClearance, boost);
        let low = quicker, high = flight;
        for (let i = 0; i < 12; i++) {
          const time = i === 0 ? quicker : (low + high) / 2;
          const candidate = PhysicsWorld.solve(ball.position, target, time);
          const netTime = this.#netTime(ball.y, candidate.y);
          const net = PhysicsWorld.trajectory(ball.position, { ...candidate, z: candidate.z - liftLoss }, netTime).position;
          if (netTime < 0 || net.z >= volleyClearance) {
            high = time; velocity = candidate;
            if (i === 0) break;
          } else low = time;
        }
      }
    }
    velocity.z -= liftLoss;
    return finishContact({ name, velocity, spin: { top: spin, side: sideSpin }, quality, target, family: command.type });
  }
  #netTime(y, vy) {
    const ratio = 1 + PhysicsWorld.DRAG * y / vy;
    return ratio > 0 ? -Math.log(ratio) / PhysicsWorld.DRAG : -1;
  }
  static #planFinish(start, aimX, end, settings, sideways) {
    const axis = sideways ? 'x' : 'y';
    const side = Math.sign(aimX);
    const backRoom = Math.max(0, Court.HALF_WIDTH - 2 * Court.BALL_RADIUS - side * start.x);
    const backOffset = aimX / settings.sideAim * Math.min(settings.backExitOffset, backRoom);
    const exit = sideways ? { x: side * Court.HALF_WIDTH, y: -end * 5.55 } :
      { x: start.x + backOffset, y: -end * Court.HALF_LENGTH };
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
