/** Mesh sometimes catches the ball unevenly, without adding energy to its rebound. */
export default class FenceRebound {
  static DEFLECTION_CHANCE = .5;
  #random;
  constructor(random = Math.random) { this.#random = random; }

  apply(velocity, axis) {
    if (this.#random() >= FenceRebound.DEFLECTION_CHANCE) return false;
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const tangent = axis === 'x' ? 'y' : 'x';
    velocity[axis] *= .65 + this.#random() * .5;
    velocity[tangent] += (this.#random() * 2 - 1) * speed * .65;
    velocity.z += (this.#random() * 2 - 1) * speed * .45;
    const reduction = Math.min(1, speed / (Math.hypot(velocity.x, velocity.y, velocity.z) || 1));
    for (const component of ['x', 'y', 'z']) velocity[component] *= reduction;
    return true;
  }
}
