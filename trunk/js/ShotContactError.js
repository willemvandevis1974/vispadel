import MathUtils from './MathUtils.js';
import Court from './Court.js';

/** Shared contact demands and physical mishits; never changes a rally ruling. */
export default class ShotContactError {
  static LEVELS = Object.freeze({
    // Mishit chances, calibrated against physical point losses in the tests.
    easy: Object.freeze({ pressured: .20, severe: .48, fence: .54 }),
    medium: Object.freeze({ pressured: .115, severe: .275, fence: .37 }),
    hard: Object.freeze({ pressured: .055, severe: .15, fence: .30 })
  });
  static FENCE_READ_TIME = Object.freeze({ easy: .16, medium: .11, hard: .07 });

  static demands(player, ball, rules = {}) {
    const velocity = ball.actualVelocity ?? ball.velocity ?? { x: 0, y: 0, z: 0 };
    const pace = Math.hypot(velocity.x, velocity.y, velocity.z);
    const stretch = MathUtils.clamp((MathUtils.distance(player, ball) - .85) / .55, 0, 1);
    const low = MathUtils.clamp((.9 - ball.z) / .7, 0, 1);
    const side = MathUtils.clamp((.65 - (Court.HALF_WIDTH - Math.abs(ball.x))) / .65, 0, 1);
    const back = MathUtils.clamp((.65 - (Court.HALF_LENGTH - Math.abs(ball.y))) / .65, 0, 1);
    const rebound = ball.rebound;
    const recent = rebound ? MathUtils.clamp(1 - rebound.age / .65, 0, 1) : 0;
    const glass = ball.glassContacts ?? rules.glassContacts ?? 0;
    const cramped = MathUtils.clamp((Math.max(side * .75, back * .65) + Math.min(side, back) * .2) *
      (.45 + low * .55) + (glass >= 2 ? .18 * recent * low : 0), 0, 1);
    const mesh = ball.fenceRebound ?? (rebound?.material === 'fence' ? rebound : null);
    const meshRecent = mesh ? MathUtils.clamp(1 - mesh.age / .65, 0, 1) : 0;
    const fence = mesh ?
      MathUtils.clamp((.42 + (mesh.deflected ? .25 : 0) + low * .2) * meshRecent + low * .15, 0, 1) : 0;
    return { pace, stretch, low, cramped, fence };
  }

  static severity(player, ball, rules, pressure = 0, command = {}) {
    const demands = this.demands(player, ball, rules);
    const pace = MathUtils.clamp((demands.pace - 8) / 6, 0, 1);
    const running = MathUtils.clamp((player.speed ?? 0) / 4.4, 0, 1);
    const footwork = demands.stretch * (.45 + pace * .4) + running * pace * .2;
    const attack = command.type === 'attack' ? demands.low * (command.charge ?? 0) * .4 : 0;
    // A slowing rebound relieves pace, but cannot instantly settle a defender
    // who is still running into a difficult contact.
    return MathUtils.clamp(Math.max(pressure * Math.max(pace, running * .8), footwork, demands.cramped, demands.fence, attack), 0, 1);
  }

  static probability(severity, difficulty = 'easy') {
    const level = this.LEVELS[difficulty] ?? this.LEVELS.easy;
    if (severity <= .25) return 0;
    if (severity < .6) return level.pressured * (severity - .25) / .35;
    return MathUtils.lerp(level.pressured, level.severe, MathUtils.clamp((severity - .6) / .3, 0, 1));
  }

  static apply(velocity, { player, ball, rules, command, pressure = 0, difficulty = 'easy', assistance = .48, seed = 23 }) {
    const severity = this.severity(player, ball, rules, pressure, command);
    const ai = player.controller?.kind === 'ai';
    const level = this.LEVELS[ai ? difficulty : 'easy'] ?? this.LEVELS.easy;
    const mesh = this.demands(player, ball, rules).fence;
    const fenceChance = level.fence * MathUtils.clamp((mesh - .1) / .5, 0, 1);
    const chance = Math.max(this.probability(severity, ai ? difficulty : 'easy'), fenceChance);
    const probability = ai ? chance : chance * assistance;
    // Mix all seed bits before sampling: adjacent seeds must not produce the
    // same first roll. The result remains fixed through frames and previews.
    let mixed = seed ^ (player.controller?.contactSeed ?? 0) ^
      Math.imul((ball.shotId ?? 0) + 1, 83492791) ^ Math.imul((player.id ?? 0) + 1, 19349663);
    mixed = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
    mixed = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
    const random = MathUtils.seeded(mixed ^ (mixed >>> 16));
    if (random() >= probability) return { velocity, error: null, severity };
    const kind = random();
    const result = { ...velocity };
    let error;
    if (kind < .6) {
      // A late/closed racket loses lift. The intended shot is not re-solved.
      result.z -= Math.max(2.4, Math.abs(result.z) * (.65 + random() * .25));
      error = 'lost-lift';
    } else if (kind < .8) {
      const power = 1.65 + random() * .3;
      result.x *= power; result.y *= power; result.z += .5;
      error = 'overhit';
    } else {
      const side = Math.sign(ball.x) || (random() < .5 ? -1 : 1);
      result.x += side * Math.hypot(result.x, result.y) * (.35 + random() * .3);
      error = 'wide';
    }
    return { velocity: result, error, severity };
  }
}
