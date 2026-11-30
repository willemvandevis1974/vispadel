/** A half-turn of the view preserves the real court, rules and player assignments. */
export default class CourtView {
  #sign = 1;

  get sign() { return this.#sign; }

  update(keepNear, playerEnd) {
    const sign = keepNear && playerEnd > 0 ? -1 : 1;
    const changed = sign !== this.#sign;
    this.#sign = sign;
    return changed;
  }

  vector({ x, y }) { return { x: x * this.#sign || 0, y: y * this.#sign || 0 }; }
}
