import PlayerController from './PlayerController.js';
import MathUtils from './MathUtils.js';

/** Transport-independent command adapter. A WebRTC/WebSocket host can call submit(). */
export default class RemoteController extends PlayerController {
  #sequence = -1;
  #latest = { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shot: null };
  #shot = null;
  #age = Infinity;
  get kind() { return 'remote'; }
  submit(command) {
    if (!Number.isSafeInteger(command?.sequence) || command.sequence <= this.#sequence) return false;
    const vector = value => MathUtils.normalize(MathUtils.clamp(Number(value?.x) || 0, -1, 1), MathUtils.clamp(Number(value?.y) || 0, -1, 1));
    this.#sequence = command.sequence; this.#age = 0;
    this.#latest = { move: vector(command.move), aim: vector(command.aim) };
    if (['attack', 'neutral', 'defense'].includes(command.shot?.type)) this.#shot = { type: command.shot.type, charge: MathUtils.clamp(Number(command.shot.charge) || 0, 0, 1) };
    return true;
  }
  sample(_context, dt) {
    this.#age += dt;
    const shot = this.#shot; this.#shot = null;
    if (this.#age > 0.3) return super.sample(); // A disconnected controller must not keep walking.
    return { ...this.#latest, shot };
  }
  reset() { this.#shot = null; this.#age = Infinity; }
}
