/** Presentation state only: confirmed contacts never change a player's swing or hit rules. */
export default class RacketAnimation {
  static DURATION = .32;
  static CONTACT_HOLD = .025;
  #contacts = new Map();

  contact(player, position, time, facing, backhand) {
    this.#contacts.set(player.id, { x: position.x - player.x, y: position.y - player.y,
      z: position.z, time, facing, backhand });
  }

  pose(player, time) {
    const contact = this.#contacts.get(player.id);
    if (!contact) return null;
    const age = time - contact.time;
    if (age < 0 || age >= RacketAnimation.DURATION) {
      this.#contacts.delete(player.id);
      return null;
    }
    const progress = Math.max(0, (age - RacketAnimation.CONTACT_HOLD) /
      (RacketAnimation.DURATION - RacketAnimation.CONTACT_HOLD));
    const recovery = progress * progress * (3 - 2 * progress);
    return { position: { x: player.x + contact.x, y: player.y + contact.y, z: contact.z },
      facing: contact.facing, backhand: contact.backhand, weight: 1 - recovery,
      followThrough: Math.sin(progress * Math.PI) * .28 };
  }

  reset() { this.#contacts.clear(); }
}
