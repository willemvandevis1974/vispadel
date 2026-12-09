import AIProfile from './AIProfile.js';
import AIShotPressure from './AIShotPressure.js';
import Court from './Court.js';
import MathUtils from './MathUtils.js';
import ShotSelector from './ShotSelector.js';

export default class AIShotTactics {
  #shots;
  #physics;
  #random;

  constructor(shots, physics, random = Math.random) {
    this.#shots = shots;
    this.#physics = physics;
    this.#random = random;
  }

  choose(original, { player, ball, rules, end, difficulty, opponents }) {
    if (player.controller.kind !== 'ai' || original.planted || !opponents.length) return original;
    const level = AIProfile.forDifficulty(difficulty);
    const pressure = player.controller.contactPressure?.(player, ball, rules, difficulty) ?? 0;
    const quality = ShotSelector.contactQuality(player, ball, pressure);
    const canChangeStroke = pressure <= AIShotPressure.BLOCK_PRESSURE && quality >= .72;
    const receiving = rules.service && rules.landed && rules.receiver === player.id;
    // Serves are often taken low or on the move. Pick a lane even when the
    // receiver can only steer the return they were already going to play.
    const canSteerServe = receiving && pressure <= AIShotPressure.LOB_PRESSURE && quality >= .4;
    if (!canChangeStroke && !canSteerServe) return original;
    const improvise = this.#random() < level.improvisation;
    if (improvise && !receiving) return original;

    const preview = command => this.#shots.previewAI(player, ball, rules, command, end, difficulty);
    const intended = preview(original);
    if (intended.finish || intended.name === 'Sidewall boast' || intended.name === 'Smash') return original;

    const aimLimit = canChangeStroke ? .84 : .72;
    const aimAt = x => {
      const direction = Math.sign(x - ball.x);
      const room = Court.HALF_WIDTH - direction * ball.x;
      return MathUtils.clamp((x - ball.x) * Court.HALF_WIDTH / (3.8 * room), -aimLimit, aimLimit);
    };
    const aimed = (command, x, y = command.aim.y) => ({ ...command, aim: { x, y } });
    const changeFamily = canChangeStroke && !improvise && !original.minimumFlight && !rules.wallRebound;
    const deep = changeFamily && ball.z < ShotSelector.HIGH_CONTACT
      ? { type: 'attack', charge: .13, aim: { x: 0, y: -end * .3 } } : original;
    const width = canChangeStroke ? 3.4 : 2.8;
    const candidates = [original, ...[-width, 0, width].map(x => aimed(deep, aimAt(x)))];
    if (changeFamily && ball.z < ShotSelector.HIGH_CONTACT && quality >= .82 && pressure < .3) {
      candidates.push(...[-1, 1].map(side => aimed({ type: 'defense', charge: .55 }, side * .43, end * .6)));
      if (Math.abs(player.y) < 5.8) {
        candidates.push(...[-1, 1].map(side => aimed({ type: 'defense', charge: .10 }, side * .74, end * .45)));
      }
      if (level.readReturn && quality >= .9 && Math.abs(ball.y) >= 5 && Math.abs(ball.x) > .3) {
        candidates.push(aimed({ type: 'neutral', charge: .13 }, -Math.sign(ball.x), 0));
      }
    }

    const distinct = new Set();
    const choices = [];
    const bothForward = opponents.every(opponent => -end * opponent.y < 4.6);
    for (const command of candidates) {
      const shot = command === original ? intended : preview(command);
      const key = `${shot.name}:${Math.round(shot.target.x * 2)}:${Math.round(shot.target.y * 2)}`;
      if (distinct.has(key)) continue;
      distinct.add(key);
      const path = this.#physics.predict({ position: ball.position, velocity: shot.velocity, spin: shot.spin, speed: ball.speed }, -end);
      const bounce = path.find(point => point.bounces === 1);
      if (!bounce || bounce.wallBeforeLanding) continue;
      let weight = 1;
      if (!improvise) {
        const score = level.readReturn
          ? this.#returnDifficulty(path, opponents, end, level.setupValue)
          : this.#opening(bounce, opponents, end);
        const lob = shot.name === 'Lob' ? (bothForward ? .65 : -.32) : 0;
        weight = Math.exp((score + lob) * level.aimPreference);
      }
      choices.push({ command, weight });
    }
    let roll = this.#random() * choices.reduce((sum, choice) => sum + choice.weight, 0);
    for (const { command, weight } of choices) {
      roll -= weight;
      if (roll < 0) return command;
    }
    return original;
  }

  #opening(bounce, opponents, end) {
    const distance = Math.min(...opponents.map(opponent => MathUtils.distance(opponent, bounce)));
    const depth = -end * bounce.y;
    return MathUtils.clamp(distance / 5, 0, 1.3) + depth * .06 - bounce.time * .15;
  }

  #returnDifficulty(path, opponents, end, setupValue) {
    let easiest = 1.45;
    let displacement = 0;
    for (const point of path) {
      if (point.wallBeforeLanding || point.z < .25 || point.z > 3.15) continue;
      for (const opponent of opponents) {
        // Let the defender's current momentum carry briefly before they can change direction.
        const { velocity, maxSpeed } = opponent;
        const drift = Math.min(.25, point.time);
        const position = {
          x: MathUtils.clamp(opponent.x + velocity.x * drift, -4.66, 4.66),
          y: -end * MathUtils.clamp(-end * (opponent.y + velocity.y * drift), .38, 9.65)
        };
        const travel = Math.max(0, MathUtils.distance(position, point) - .85) / maxSpeed;
        const overhead = point.z >= ShotSelector.HIGH_CONTACT && -end * point.y < 5 ? .25 : 0;
        const margin = travel - point.time - overhead;
        if (margin >= easiest) continue;
        easiest = margin;
        displacement = Math.abs(point.x - opponent.x) / Court.HALF_WIDTH;
      }
    }
    return MathUtils.clamp(easiest, -1.35, 1.15) + setupValue * Math.min(displacement, 1);
  }
}
