import MathUtils from './MathUtils.js';

/** Camera-relative turn for a fish's illustrated sprite sheet. */
export default class FishSprite {
  #sheet = new Image();
  #profile = new Image();
  #turn = 0;

  constructor(name) {
    this.#sheet.src = new URL(`../resources/${name}-turn.svg`, import.meta.url);
    this.#profile.src = new URL(`../resources/${name}.svg`, import.meta.url);
  }

  get #sheetReady() { return this.#sheet.complete && this.#sheet.naturalWidth > 0; }
  get #profileReady() { return this.#profile.complete && this.#profile.naturalWidth > 0; }
  get ready() { return this.#sheetReady || this.#profileReady; }
  get turn() { return this.#turn; }

  update(player, ball, viewSign, holdingContact, dt) {
    if (holdingContact) return;
    const travel = MathUtils.clamp(-player.velocity.y * viewSign / 3, -1, 1);
    const looking = MathUtils.clamp((player.y - ball.y) * viewSign / 6, -1, 1) * .55;
    const target = MathUtils.lerp(looking, travel, Math.abs(travel));
    this.#turn = MathUtils.damp(this.#turn, target, 12, dt);
  }

  draw(ctx, x, y, width, height) {
    if (!this.#sheetReady) {
      if (this.#profileReady) ctx.drawImage(this.#profile, x, y, width, height);
      return;
    }
    const frameWidth = 160;
    const lastFrame = this.#sheet.naturalWidth / frameWidth - 1;
    const frame = Math.round((this.#turn + 1) * lastFrame / 2);
    ctx.drawImage(this.#sheet, frame * frameWidth, 0, frameWidth, this.#sheet.naturalHeight, x, y, width, height);
  }
}
