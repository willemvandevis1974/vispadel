import PlayerController from './PlayerController.js';
import BackwallBoast from './BackwallBoast.js';

export default class KeyboardController extends PlayerController {
  #input;
  #approach = null;
  #preparing = false;
  #unsubscribe;
  constructor(input) {
    super(); this.#input = input;
    this.#unsubscribe = input.onReset(() => { this.#approach = null; this.#preparing = false; });
  }
  get kind() { return 'human'; }
  get charge() { return this.#input.charge; }
  preview(end) {
    const intent = this.#input.preview(end);
    return intent && { ...intent, approach: this.#approach };
  }
  sample(context, dt) {
    const command = this.#input.poll(dt, context.end, context.phase === 'serve' && context.server === context.player.id, context.movementView);
    if (command.planted && !this.#preparing) {
      // Capture before Player.update applies Space's immediate stop. This also
      // handles a tap pressed and released between two simulation ticks.
      this.#approach = context.phase === 'rally' && context.ball ? BackwallBoast.capture(context.player, context.ball, context.end) : null;
    }
    if (command.shot && this.#approach) command.shot.approach = { ...this.#approach };
    this.#preparing = Boolean(command.planted && !command.shot);
    if (!this.#preparing) this.#approach = null;
    return command;
  }
  // Player placement clears shots while a held joystick stays live for the next point.
  reset() { this.#input.reset({ preserveStick: true }); }
  dispose() { this.#unsubscribe(); }
}
