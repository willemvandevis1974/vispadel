import MathUtils from './MathUtils.js';

/** Natural depth cues: perspective, spherical shading, a soft shadow and a short bubble wake. */
export default class BallRenderer {
  static PERSPECTIVE_EMPHASIS = 1.2;
  static TRAIL_SECONDS = .28;
  static BUBBLE_INTERVAL = .02;
  #camera;
  #trail = [];
  #clock = 0;
  #lastAge = 0;
  #previous = null;
  #nextBubble = 0;
  #random = MathUtils.seeded(3213);
  #impact = null;

  constructor(camera) { this.#camera = camera; }

  update(ball, dt, flying = ball.active) {
    this.#clock += dt;
    if (this.#impact) {
      this.#impact.age += dt;
      if (this.#impact.age > .14) this.#impact = null;
    }
    if (!flying || ball.age < this.#lastAge) {
      this.#trail = []; this.#previous = null; this.#nextBubble = this.#clock;
    }
    this.#lastAge = ball.age;
    this.#trail = this.#trail.filter(point => this.#clock - point.time <= BallRenderer.TRAIL_SECONDS);
    if (flying && dt > 0) {
      const position = ball.position, previous = this.#previous ?? position;
      const moved = !this.#previous || Math.hypot(position.x - previous.x, position.y - previous.y, position.z - previous.z) > .0001;
      if (!this.#previous) this.#nextBubble = this.#clock;
      if (moved) {
        // Emit at fixed times and interpolate along the actual path, independent of rendering rate.
        for (; this.#nextBubble <= this.#clock; this.#nextBubble += BallRenderer.BUBBLE_INTERVAL) {
          const fraction = MathUtils.clamp((this.#nextBubble - (this.#clock - dt)) / dt, 0, 1);
          this.#trail.push({ x: MathUtils.lerp(previous.x, position.x, fraction),
            y: MathUtils.lerp(previous.y, position.y, fraction), z: MathUtils.lerp(previous.z, position.z, fraction),
            time: this.#nextBubble, size: .14 + this.#random() * .18, phase: this.#random() * Math.PI * 2 });
        }
      } else this.#nextBubble = this.#clock + BallRenderer.BUBBLE_INTERVAL;
      this.#previous = position;
    }
  }

  impact(type, position) {
    if (['bounce', 'glass', 'fence', 'net', 'racket'].includes(type)) this.#impact = { type, axis: position.axis, age: 0 };
  }

  radiusAt(position) {
    const p = this.#camera.project(position.x, position.y, position.z);
    const reference = this.#camera.project(0, 0, 1).scale;
    const phone = this.#camera.phoneLayout;
    return MathUtils.clamp(p.scale * .15 * (p.scale / reference) ** BallRenderer.PERSPECTIVE_EMPHASIS * (phone ? 1.15 : 1), phone ? 4 : 3.5, 11);
  }

  drawShadow(ctx, ball, opacity = 1) {
    const p = this.#camera.project(ball.x, ball.y, .025);
    if (p.depth <= 0) return;
    const width = Math.max(2, p.scale * (.16 + ball.z * .035));
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(width, width * .43);
    ctx.globalAlpha = opacity;
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(0,25,31,${.38 / (1 + ball.z * .45)})`);
    gradient.addColorStop(.45, `rgba(0,25,31,${.2 / (1 + ball.z * .45)})`);
    gradient.addColorStop(1, '#00191f00');
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }

  draw(ctx, ball, opacity = 1) {
    const p = this.#camera.project(ball.x, ball.y, ball.z);
    if (p.depth <= 0) return;
    const radius = this.radiusAt(ball.position);
    ctx.save();
    ctx.globalAlpha = opacity;
    this.#drawTrail(ctx);
    ctx.translate(p.x, p.y);
    const contact = this.#impact;
    const pulse = contact ? Math.exp(-contact.age / .035) : 0;
    if (contact && ['bounce', 'glass', 'fence'].includes(contact.type)) {
      const axis = contact.type === 'bounce' ? 'z' : contact.axis;
      if (axis) {
        const normal = { ...ball.position }; normal[axis] += 1;
        const q = this.#camera.project(normal.x, normal.y, normal.z);
        ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
        ctx.scale(1 - pulse * .17, 1 + pulse * .1);
      }
    }
    const gradient = ctx.createRadialGradient(-radius * .34, -radius * .4, radius * .04, 0, 0, radius);
    gradient.addColorStop(0, '#ffffe9'); gradient.addColorStop(.3, '#f5fbb0');
    gradient.addColorStop(.72, '#d5e85c'); gradient.addColorStop(1, '#70942d');
    ctx.shadowColor = '#e7f48b66'; ctx.shadowBlur = 2 + radius * .35;
    ctx.fillStyle = gradient; ctx.strokeStyle = '#102f2d'; ctx.lineWidth = MathUtils.clamp(radius * .22, 1.2, 1.8);
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    ctx.strokeStyle = '#547031a6'; ctx.lineWidth = Math.max(.65, radius * .12);
    ctx.beginPath(); ctx.arc(-radius * .72, radius * .04, radius * .86, -.95, 1.05); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,235,${.6 + pulse * .3})`;
    ctx.beginPath(); ctx.ellipse(-radius * .32, -radius * .38, radius * .28, radius * .16, -.45, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawLocator(ctx, ball, viewport, strength, opacity = 1) {
    const p = this.#camera.project(ball.x, ball.y, ball.z), pad = 14;
    if (p.depth <= 0) return;
    const x = MathUtils.clamp(p.x, viewport.x + pad, viewport.x + viewport.width - pad);
    const y = MathUtils.clamp(p.y, viewport.y + pad, viewport.y + viewport.height - pad);
    const outside = x !== p.x || y !== p.y;
    if (!outside && !strength) return;
    ctx.save(); ctx.translate(x, y);
    ctx.globalAlpha = (outside ? .95 : strength) * opacity;
    ctx.fillStyle = '#faffc2'; ctx.strokeStyle = '#082f37'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (outside) {
      ctx.rotate(Math.atan2(p.y - y, p.x - x));
      ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath();
      ctx.lineWidth = 3; ctx.stroke(); ctx.fill();
    } else {
      ctx.arc(0, 0, this.radiusAt(ball.position) + 5, 0, Math.PI * 2);
      ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = '#faffc2'; ctx.lineWidth = 1.8; ctx.stroke();
    }
    ctx.restore();
  }

  #drawTrail(ctx) {
    for (const point of this.#trail) {
      const age = this.#clock - point.time, freshness = 1 - age / BallRenderer.TRAIL_SECONDS;
      if (age <= .001) continue;
      const p = this.#camera.project(point.x + Math.sin(point.phase + age * 7) * age * .15,
        point.y + Math.cos(point.phase + age * 5) * age * .1, point.z + age * .55);
      if (p.depth <= 0) continue;
      const radius = MathUtils.clamp(this.radiusAt(point) * point.size * (1 + age), .65, 2.8);
      ctx.strokeStyle = `rgba(195,240,235,${freshness * .55})`;
      ctx.fillStyle = `rgba(153,221,216,${freshness * .05})`; ctx.lineWidth = Math.max(.65, radius * .26);
      ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = `rgba(243,255,246,${freshness * .65})`;
      ctx.beginPath(); ctx.arc(p.x - radius * .32, p.y - radius * .35, Math.max(.3, radius * .19), 0, Math.PI * 2); ctx.fill();
    }
  }
}
