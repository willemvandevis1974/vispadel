import PlayerController from './PlayerController.js';

export default class KeyboardController extends PlayerController {
  #input;
  constructor(input) { super(); this.#input = input; }
  get kind() { return 'human'; }
  get charge() { return this.#input.charge; }
  sample(context, dt) { return this.#input.poll(dt, context.end); }
  reset() { this.#input.reset(); }
}
