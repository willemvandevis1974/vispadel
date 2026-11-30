import Court from './Court.js';

/** A fish's rounded body core; decorative fins, racket and tail edges are excluded. */
export default class BodyCollider {
  #radius = 0.16;
  #centerHeight = 0.9;
  #halfHeight = 0.5;
  touches(player, ball) {
    const radius = this.#radius + Court.BALL_RADIUS;
    const dx = (ball.x - player.x) / radius;
    const dy = (ball.y - player.y) / radius;
    const dz = (ball.z - this.#centerHeight) / (this.#halfHeight + Court.BALL_RADIUS);
    return dx * dx + dy * dy + dz * dz < 1;
  }
}
