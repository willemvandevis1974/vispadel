import PlayerController from './PlayerController.js';
import MathUtils from './MathUtils.js';

export default class GamepadController extends PlayerController {
  #index;
  #held = [0, 0];
  constructor(index = 0) { super(); this.#index = index; }
  get kind() { return 'gamepad'; }
  get charge() { return Math.max(...this.#held); }
  sample(context, dt) {
    const pad = navigator.getGamepads?.()[this.#index];
    if (!pad?.connected) { this.reset(); return super.sample(); }
    const axis = value => Math.abs(value || 0) < 0.16 ? 0 : value;
    const sign = context?.viewSign ?? 1;
    const stick = MathUtils.normalize(axis(pad.axes[0]), -axis(pad.axes[1]));
    const courtMove = { x: stick.x * sign, y: stick.y * sign };
    const move = context?.movementView?.vector(stick) ?? courtMove;
    const aim = MathUtils.normalize(axis(pad.axes[2]) * sign, -axis(pad.axes[3]) * sign);
    let shot = null;
    for (let i = 0; i < 2; i++) {
      if (pad.buttons[i]?.pressed) this.#held[i] = Math.min(1, this.#held[i] + dt);
      else if (this.#held[i]) { shot = { type: i === 0 ? 'attack' : 'defense', charge: this.#held[i] }; this.#held[i] = 0; }
    }
    return { move, aim: Math.hypot(aim.x, aim.y) > 0.1 ? aim : courtMove, shot };
  }
  reset() { this.#held = [0, 0]; }
}
