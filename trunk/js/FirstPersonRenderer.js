import FirstPersonCamera from './FirstPersonCamera.js';
import FirstPersonHUD from './FirstPersonHUD.js';
import FirstPersonScene from './FirstPersonScene.js';
import RacketAnimation from './RacketAnimation.js';
import WorldRenderer from './WorldRenderer.js';

export default class FirstPersonRenderer {
  #surface;
  #canvas;
  #hudCanvas;
  #ctx;
  #scene;
  #world;
  #camera = new FirstPersonCamera();
  #hud = new FirstPersonHUD();
  #rackets = new RacketAnimation();
  #abort = new AbortController();
  #drag;
  #previousTap = -Infinity;
  #lookEnabled = false;
  #view;

  constructor(surface, inputCanvas, court, onAvailability) {
    this.#surface = surface;
    this.#canvas = surface.querySelector('#first-person-world');
    this.#hudCanvas = surface.querySelector('#first-person-hud');
    this.#ctx = this.#hudCanvas.getContext('2d');
    this.#scene = new FirstPersonScene(court);
    this.#loadWorld();
    const options = { signal: this.#abort.signal };
    this.#canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.#world = null; this.hide();
      onAvailability();
    }, options);
    this.#canvas.addEventListener('webglcontextrestored', () => {
      this.#loadWorld();
      onAvailability();
    }, options);
    this.#bindLook(inputCanvas, options);
  }

  #loadWorld() {
    try { this.#world = new WorldRenderer(this.#canvas, this.#scene.opaque, this.#scene.glass); }
    catch { this.#world = null; }
  }

  get available() { return Boolean(this.#world && this.#ctx); }
  get movementView() { return this.#surface.hidden ? null : this.#camera; }
  pan(position) { return this.#camera.pan(position); }
  racketContact(player, position, time, end, receiving) {
    this.#rackets.contact(player, position, time, position.x > player.x ? 1 : -1,
      receiving ? player.lane === -1 : (position.x - player.x) * -end < 0);
  }
  resetRackets() { this.#rackets.reset(); this.#camera.reset(); }

  hide() {
    this.#surface.hidden = true;
    this.#lookEnabled = false;
    this.#drag = null;
    this.#previousTap = -Infinity;
  }

  #bindLook(canvas, options) {
    canvas.addEventListener('pointerdown', event => {
      if (!this.#lookEnabled || this.#drag || event.button !== 0) return;
      const bounds = this.#surface.getBoundingClientRect(), { clientX: x, clientY: y } = event;
      if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
      this.#drag = { id: event.pointerId, x, y, travel: 0 };
      canvas.setPointerCapture(event.pointerId);
    }, options);
    canvas.addEventListener('pointermove', event => {
      const drag = this.#drag;
      if (!this.#lookEnabled || drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.x = event.clientX; drag.y = event.clientY;
      drag.travel += Math.hypot(dx, dy);
      if (drag.travel > 3) this.#camera.look(dx);
    }, options);
    canvas.addEventListener('pointerup', event => {
      if (this.#drag?.id !== event.pointerId) return;
      if (this.#drag.travel < 7) {
        if (event.timeStamp - this.#previousTap < 320) {
          this.#camera.recenter();
          this.#previousTap = -Infinity;
        } else this.#previousTap = event.timeStamp;
      }
      this.#drag = null;
    }, options);
    const cancel = event => {
      if (this.#drag?.id === event.pointerId) this.#drag = null;
    };
    canvas.addEventListener('pointercancel', cancel, options);
    canvas.addEventListener('lostpointercapture', cancel, options);
    window.addEventListener('blur', () => { this.#drag = null; }, options);
    window.addEventListener('keydown', event => {
      if (this.#lookEnabled && event.code === 'KeyR' && !event.target.closest?.('input, select, textarea, button')) this.#camera.recenter();
    }, options);
  }

  render(game, dt, { viewport, sideRails }) {
    const { x, y, width, height } = viewport;
    if (width <= 0 || height <= 0) { this.hide(); return; }
    this.#surface.hidden = false;
    this.#lookEnabled = !game.paused && game.phase !== 'finished';
    if (!this.#lookEnabled) this.#drag = null;
    this.#resize(x, y, width, height);
    const [player, partner] = game.players;
    this.#camera.update(player, Math.sign(player.y) || game.score.end(player.team), game.ball, {
      incoming: game.firstPersonReturn, serving: game.phase === 'serve' && game.score.server === player.id,
      partner: ['serve', 'rally'].includes(game.phase) ? partner : null,
      width, height, dt, sideRails
    });
    const { opaque, overlay } = this.#scene.frame(game, this.#camera, this.#rackets);
    this.#world.render(this.#camera, opaque, overlay, game.time);
    this.#hud.draw(this.#ctx, width, height, game, this.#camera, this.#rackets.pose(player, game.time));
  }

  #resize(x, y, width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const view = [x, y, width, height, dpr];
    if (this.#view?.every((value, i) => value === view[i])) return;
    this.#view = view;
    Object.assign(this.#surface.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    for (const canvas of [this.#canvas, this.#hudCanvas]) {
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    }
    this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  dispose() {
    this.#abort.abort();
    this.#world?.dispose();
    this.hide();
  }
}
