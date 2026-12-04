import MathUtils from './MathUtils.js';

/** Bounded placement mistakes, sampled once at actual AI racket contact. */
export default class AIShotVariation {
  static LEVELS = Object.freeze({
    easy: Object.freeze({ shortLob: .38, looseReturn: .24, depthSpread: 1, sideSpread: .7 }),
    medium: Object.freeze({ shortLob: .22, looseReturn: .12, depthSpread: .6, sideSpread: .4 }),
    hard: Object.freeze({ shortLob: .08, looseReturn: .04, depthSpread: .25, sideSpread: .18 })
  });
  #random;
  constructor(seed = 1471) { this.#random = MathUtils.seeded(seed); }

  vary(target, flight, { name, player, opponents = [], end, quality = 1, pressure: incomingPressure = 0, difficulty = 'easy', wideAim = 0 }) {
    const level = AIShotVariation.LEVELS[difficulty] ?? AIShotVariation.LEVELS.easy;
    const pressure = 1 + (1 - MathUtils.clamp(quality, 0, 1)) * .6 + incomingPressure * .9;
    const spread = () => this.#random() + this.#random() - 1;
    let x = target.x + spread() * level.sideSpread * pressure;
    let depth = Math.abs(target.y) + spread() * level.depthSpread * pressure;
    let mistake = null;
    if (name === 'Lob' && this.#random() < level.shortLob * pressure) {
      // A high but underhit lob is playable overhead in the middle of the court.
      depth -= 1.8 + this.#random() * 1.8;
      flight *= .84 + this.#random() * .10;
      mistake = 'short-lob';
    } else if (this.#random() < level.looseReturn * pressure) {
      const receivers = opponents.filter(other => other.team !== player.team && other.y * end < 0 &&
        Math.abs(other.y) >= 1 && Math.abs(other.y) <= 8);
      if (receivers.length) {
        const receiver = receivers[Math.floor(this.#random() * receivers.length)];
        // Land a little beyond their stance: they can intercept beside the body
        // with a racket, rather than needing to chase a well-placed deep ball.
        x = receiver.x + (this.#random() < .5 ? -.6 : .6);
        depth = Math.abs(receiver.y) + 1.2 + this.#random();
        flight = Math.min(name === 'Lob' ? 2.5 : 1.8, flight + .12 + this.#random() * .16);
        mistake = 'loose-return';
      }
    }
    const sideLimit = MathUtils.lerp(4.1, 4.65, mistake ? 0 : wideAim);
    return { target: { x: MathUtils.clamp(x, -sideLimit, sideLimit), y: -end * MathUtils.clamp(depth, 1.2, 9.2), z: target.z },
      flight, mistake };
  }
}
