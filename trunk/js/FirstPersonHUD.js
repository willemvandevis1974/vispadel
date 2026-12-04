import ChargeIndicator from './ChargeIndicator.js';
import FirstPersonCamera from './FirstPersonCamera.js';
import MathUtils from './MathUtils.js';

export default class FirstPersonHUD {
  draw(ctx, width, height, game, camera, contact) {
    ctx.clearRect(0, 0, width, height);
    this.#racket(ctx, width, height, game.players[0].swing, contact, camera);
    const call = game.rallyCall;
    if (call?.remaining > 0) {
      if (call.first) this.#marker(ctx, width, height, camera.project(call.first), '1', '#ecf7b8');
      if (call.position) this.#marker(ctx, width, height, camera.project(call.position), call.first ? '2' : '', '#ffbf96');
    } else if (['serve', 'rally'].includes(game.phase)) {
      const point = camera.project(game.ball);
      if (!this.#onScreen(point, width, height)) {
        const rear = camera.rearSide?.(game.ball) ?? 0;
        if (rear) this.#rearMarker(ctx, width, height, rear);
        else this.#marker(ctx, width, height, point, '', '#f5f2a4');
      }
      else if (game.phase === 'rally' && game.ball.active)
        this.#ballOutline(ctx, point);
    }
    if (game.paused) return;
    this.#charge(ctx, width, height, ChargeIndicator.state(game));
    if (game.time < 14 && !game.input.shotActive && !camera.locked) {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = '#e9fcf0d9';
      ctx.fillText(game.phoneLayout ? 'Drag sideways · Double-tap to center' : 'Drag sideways · R to center', 13, height - 19);
    }
  }

  #racket(ctx, width, height, swing, contact, camera) {
    const size = Math.min(width, height * 1.25) * .063;
    const miss = Math.sin(swing * Math.PI) * .13;
    let x = width - size * 1.36 - width * miss, y = height - size * 1.48 - height * miss;
    const point = contact && camera.project(contact.position);
    let angle = -.39 - miss;
    if (point?.depth > FirstPersonCamera.NEAR) {
      x = MathUtils.lerp(x, MathUtils.clamp(point.x, 0, width), contact.weight);
      y = MathUtils.lerp(y, MathUtils.clamp(point.y, 0, height), contact.weight);
      angle += contact.followThrough * (contact.backhand ? -1 : 1);
    }
    ctx.save();
    ctx.translate(x, y); ctx.scale(size, size); ctx.rotate(angle);
    ctx.lineCap = 'round';
    const handle = ctx.createLinearGradient(-.13, 0, .13, 0);
    handle.addColorStop(0, '#183d45'); handle.addColorStop(.3, '#4e8985'); handle.addColorStop(1, '#112e38');
    ctx.strokeStyle = '#102f39'; ctx.lineWidth = .29;
    ctx.beginPath(); ctx.moveTo(0, .65); ctx.lineTo(0, 2.45); ctx.stroke();
    ctx.strokeStyle = handle; ctx.lineWidth = .20; ctx.stroke();
    ctx.strokeStyle = '#76a39a72'; ctx.lineWidth = .025;
    for (let y = .96; y < 2.4; y += .13) {
      ctx.beginPath(); ctx.moveTo(-.09, y); ctx.lineTo(.09, y + .048); ctx.stroke();
    }
    const face = ctx.createLinearGradient(-.7, -1, .7, .8);
    face.addColorStop(0, '#82aa92'); face.addColorStop(.25, '#316663'); face.addColorStop(1, '#102f3c');
    ctx.beginPath(); ctx.ellipse(0, 0, .64, .82, 0, 0, Math.PI * 2);
    ctx.fillStyle = face; ctx.fill();
    ctx.strokeStyle = '#143a43'; ctx.lineWidth = .135; ctx.stroke();
    ctx.strokeStyle = '#e9efab'; ctx.lineWidth = .055; ctx.stroke();
    ctx.fillStyle = '#0a2e3b';
    for (let row = -3; row <= 3; row++) for (let column = -2; column <= 2; column++) {
      if (row ** 2 / 13 + column ** 2 / 6 > 1) continue;
      ctx.beginPath(); ctx.arc(column * .155, row * .155, .039, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
  }

  #onScreen(point, width, height) {
    return point.depth > FirstPersonCamera.NEAR && point.x >= 10 && point.x <= width - 10 &&
      point.y >= 10 && point.y <= height - 10;
  }

  #ballOutline(ctx, point) {
    const radius = Math.max(7, Math.min(20, point.scale * .033 + 2.8));
    ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#123b42aa'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = '#faffc894'; ctx.lineWidth = 1.05; ctx.stroke();
  }

  #marker(ctx, width, height, point, label, color) {
    const visible = this.#onScreen(point, width, height);
    const dx = point.dx || (point.depth <= 0 ? 1e-6 : 0), dy = point.dy;
    const halfWidth = Math.max(1, width / 2 - 20), halfHeight = Math.max(1, height / 2 - 20);
    const offset = Math.max(Math.abs(dx) / halfWidth, Math.abs(dy) / halfHeight, 1e-10);
    const x = visible ? point.x : width / 2 + dx / offset, y = visible ? point.y : height / 2 + dy / offset;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#092f38e6'; ctx.strokeStyle = color; ctx.lineWidth = 1.45;
    ctx.beginPath();
    if (visible) ctx.arc(0, 0, label ? 8 : 10, 0, Math.PI * 2);
    else {
      ctx.rotate(Math.atan2(dy, dx));
      ctx.moveTo(10, 0); ctx.lineTo(-7, -7); ctx.lineTo(-7, 7); ctx.closePath();
    }
    ctx.fill(); ctx.stroke(); ctx.restore();
    if (label && visible) {
      ctx.fillStyle = color; ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }

  #rearMarker(ctx, width, height, side) {
    const color = '#f5f2a4';
    const direction = { depth: -1, dx: side * (width / 2 - 20), dy: height * .16 };
    this.#marker(ctx, width, height, direction, '', color);
    ctx.save();
    ctx.font = '650 11px system-ui, sans-serif';
    ctx.textAlign = side > 0 ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#092f38';
    ctx.fillStyle = color;
    const x = side > 0 ? width - 34 : 34, y = height * .66;
    ctx.strokeText('Behind', x, y);
    ctx.fillText('Behind', x, y);
    ctx.restore();
  }

  #charge(ctx, width, height, state) {
    if (!state) return;
    const bar = Math.min(156, width * .50), x = (width - bar) / 2, y = height - 42;
    ctx.save();
    ctx.textAlign = 'center'; ctx.font = '700 12px system-ui, sans-serif';
    ctx.lineWidth = 4; ctx.lineJoin = 'round';
    const label = state.shotLabel ? `${state.label} · ${state.shotLabel}` : state.label;
    ctx.strokeStyle = '#072f3c'; ctx.strokeText(label, width / 2, y - 11);
    ctx.fillStyle = state.color; ctx.fillText(label, width / 2, y - 11);
    ctx.fillStyle = '#062f39e6'; ctx.fillRect(x - 2, y - 2, bar + 4, 10);
    ctx.fillStyle = '#94bcb363'; ctx.fillRect(x, y, bar, 6);
    ctx.fillStyle = state.color; ctx.fillRect(x, y, bar * state.charge, 6);
    if (state.threshold !== null) {
      ctx.fillStyle = '#fff7de';
      ctx.fillRect(x + bar * state.threshold - 1, y - 2, 2, 10);
    }
    ctx.restore();
  }
}
