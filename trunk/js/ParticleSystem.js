import MathUtils from './MathUtils.js';

export default class ParticleSystem {
  #bubbles = [];
  #effects = [];
  #random = MathUtils.seeded(8201);
  #clock = 0;
  constructor() {
    for (let i = 0; i < 65; i++) this.#bubbles.push({ x: this.#random(), y: this.#random(), size: 1 + this.#random() * 4, speed: 0.012 + this.#random() * 0.024, phase: this.#random() * 6.28 });
  }
  update(dt) {
    this.#clock += dt;
    for (const bubble of this.#bubbles) { bubble.y -= bubble.speed * dt; if (bubble.y < -0.03) bubble.y = 1.03; }
    for (const effect of this.#effects) effect.age += dt;
    this.#effects = this.#effects.filter(effect => effect.age < effect.life);
  }
  emit(type, position, count = 1) {
    for (let i = 0; i < count; i++) {
      const contact = ['glass', 'fence'].includes(type);
      const dx = contact && position.axis === 'x' ? -Math.sign(position.x) * (.2 + this.#random() * .5) : (this.#random() - .5) * (type === 'bounce' ? 1.4 : .6);
      const dy = contact && position.axis === 'y' ? -Math.sign(position.y) * (.2 + this.#random() * .5) : (this.#random() - .5) * (type === 'bounce' ? 1.4 : .6);
      this.#effects.push({ type, ...position, age: 0,
        life: type === 'bounce' ? .3 : contact ? .4 : .9,
        dx, dy, size: .03 + this.#random() * .06 });
    }
    if (this.#effects.length > 220) this.#effects.splice(0, this.#effects.length - 220);
  }
  drawAmbient(ctx, width, height, foreground = false) {
    ctx.lineWidth = 1;
    for (const bubble of this.#bubbles) {
      if ((bubble.size > 3.5) !== foreground) continue;
      const x = (bubble.x + Math.sin(this.#clock * 0.5 + bubble.phase) * 0.012) * width;
      const y = bubble.y * height;
      ctx.strokeStyle = `rgba(174,233,211,${foreground ? 0.23 : 0.10})`;
      ctx.beginPath(); ctx.arc(x, y, bubble.size * (foreground ? 1.5 : 1), 0, Math.PI * 2); ctx.stroke();
      if (foreground) { ctx.fillStyle = '#d7f4d044'; ctx.beginPath(); ctx.arc(x - bubble.size * 0.3, y - bubble.size * 0.35, 0.85, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  drawWorld(ctx, camera) {
    for (const effect of this.#effects) {
      const fade = 1 - effect.age / effect.life;
      const p = camera.project(effect.x + effect.dx * effect.age, effect.y + effect.dy * effect.age, effect.z + effect.age * 0.65);
      ctx.strokeStyle = `rgba(216,246,211,${fade * .6})`; ctx.lineWidth = 1;
      if (effect.type === 'bounce') {
        const silt = camera.project(effect.x + effect.dx * effect.age, effect.y + effect.dy * effect.age, .04 + Math.sin(effect.age / effect.life * Math.PI) * .08);
        const size = Math.max(.6, effect.size * silt.scale * (.35 + effect.age));
        ctx.fillStyle = `rgba(193,219,168,${fade * .65})`;
        ctx.beginPath(); ctx.ellipse(silt.x, silt.y, size, size * .55, effect.dx, 0, Math.PI * 2); ctx.fill();
      } else { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.7, effect.size * p.scale * fade), 0, Math.PI * 2); ctx.stroke(); }
    }
  }
}
