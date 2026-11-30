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
  static SMASH_FINISH = Object.freeze({
    netDistance: 1.1, contactHeight: 2.65, charge: .85, quality: .94,
    flightTime: .17, sideRiseTime: .36, backRiseTime: .55
  });
  static ASSISTANCE = Object.freeze({
    precise: { reach: 1.1, aimAssist: 0, error: 1 },
    balanced: { reach: 1.42, aimAssist: 0.45, error: 0.48 },
    relaxed: { reach: 1.77, aimAssist: 0.8, error: 0.18 }
  });
  #random;
  #wallReturns = new WallReturnPlanner();
  #aiVariation;
  constructor(seed = 23) { this.#random = MathUtils.seeded(seed); this.#aiVariation = new AIShotVariation(seed + 1471); }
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
    const distance = MathUtils.distance(player, ball);
    const quality = MathUtils.clamp(1 - Math.abs(distance - 0.72) * 0.6 - player.speed * 0.025, 0.3, 1);
    const finish = ShotSelector.SMASH_FINISH;
    if (name === 'Smash' && Math.abs(player.y) <= finish.netDistance &&
      Math.abs(ball.y) <= finish.netDistance + .3 && ball.z >= finish.contactHeight &&
      charge >= finish.charge && quality >= finish.quality) {
      return { name, ...this.#smashFinish(ball.position, command.aim, end),
        quality, family: command.type };
    }
    const config = ShotSelector.ASSISTANCE[assistance];
    const timingError = (1 - quality) * config.error;
    const aimX = command.aim.x;
    let targetX = MathUtils.clamp(-ball.x * 0.48 + aimX * 3.5, -4.45, 4.45);
    targetX += (this.#random() - 0.5) * timingError * 3.6;
    targetX = MathUtils.lerp(targetX, MathUtils.clamp(targetX, -3.95, 3.95), config.aimAssist);
    targetDepth += command.aim.y * -end * 0.85;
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
  #smashFinish(start, aim, end) {
    const settings = ShotSelector.SMASH_FINISH;
    const sideways = Math.abs(aim.x) > .45;
    const riseTime = sideways ? settings.sideRiseTime : settings.backRiseTime;
    const flight = settings.flightTime;
    const integral = time => (1 - Math.exp(-PhysicsWorld.DRAG * time)) / PhysicsWorld.DRAG;
    // Pick a steep first bounce with enough remaining travel for the ball to rise
    // above the enclosure. The ordinary floor rebound and drag decide the exit.
    const before = integral(flight), after = PhysicsWorld.FLOOR_SPEED_RETENTION * Math.exp(-PhysicsWorld.DRAG * flight) * integral(riseTime);
    const fraction = before / (before + after);
    const exit = sideways ? { x: Math.sign(aim.x) * Court.HALF_WIDTH, y: -end * 4 } : { x: start.x, y: -end * Court.HALF_LENGTH };
    const target = { x: MathUtils.lerp(start.x, exit.x, fraction),
      y: MathUtils.lerp(start.y, exit.y, fraction), z: .034 };
    return { target, velocity: PhysicsWorld.solve(start, target, flight), spin: { top: 5, side: 0 } };
  }
}
