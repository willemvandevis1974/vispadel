import Court from './Court.js';
import MathUtils from './MathUtils.js';

export default class RallyCallRenderer {
  static CONTACT_COLOR = '#ffbd91';
  #camera;

  constructor(camera) { this.#camera = camera; }

  strength(call) {
    if (!call) return 0;
    const fade = MathUtils.clamp(call.remaining / .42, 0, 1);
    return fade * (.65 + .35 * Math.exp(-call.age * 4));
  }

  draw(ctx, call) {
    const strength = this.strength(call);
    if (!strength) return;
    const { kind, position } = call;
    const color = call.result === 'let' ? '#a6f1e7' : RallyCallRenderer.CONTACT_COLOR;
    ctx.save();
    ctx.globalAlpha = strength;
    if (kind === 'net') {
      this.#surface(ctx, [[-5,0,0],[5,0,0],[5,0,.92],[0,0,.88],[-5,0,.92]], color);
      if (position) this.#contact(ctx, position, color);
    } else if (position && (kind === 'wall' || kind === 'out')) {
      const { vertices, rail } = this.#panel(call);
      this.#surface(ctx, vertices, color);
      if (kind === 'out') {
        ctx.setLineDash([3, 3]);
        this.#line(ctx, rail, position, color, 2);
        ctx.setLineDash([]);
        this.#contact(ctx, position, color);
      } else this.#contact(ctx, position, color);
    } else if (kind === 'double-bounce') {
      this.#doubleBounce(ctx, call, color);
    } else if (kind === 'floor' || kind === 'service-box') {
      if (kind === 'service-box') {
        const x = call.side * Court.HALF_WIDTH, y = call.end * Court.SERVICE_LINE;
        this.#surface(ctx, [[0,0,.03],[x,0,.03],[x,y,.03],[0,y,.03]], '#a6f1e7');
      }
      this.#floorRing(ctx, position, .52, color);
    } else if (position) this.#contact(ctx, position, color);
    ctx.restore();
  }

  #panel({ axis, kind, material, height, position }) {
    const side = axis === 'x';
    const along = side ? position.y : position.x;
    let breaks = [-5,-2.5,0,2.5,5];
    if (side) breaks = height === 3 ? [-6,0,6] : along < 0 ? [-10,-8,-6] : [6,8,10];
    const index = breaks.findIndex((value, i) => i > 0 && along <= value);
    const slot = index < 0 ? breaks.length - 1 : index;
    const low = breaks[slot - 1], high = breaks[slot];
    const upperMesh = height === 4 && (kind === 'out' || material === 'fence');
    const bottom = upperMesh ? 3 : 0, top = upperMesh ? 4 : 3;
    const vertex = (value, z) => side ? [position.x, value, z] : [value, position.y, z];
    const [x, y, z] = vertex(MathUtils.clamp(along, low, high), top);
    return { vertices: [vertex(low, bottom), vertex(high, bottom), vertex(high, top), vertex(low, top)], rail: { x, y, z } };
  }

  #doubleBounce(ctx, { first, position, age }, color) {
    const firstColor = '#e6f4ce';
    this.#floorRing(ctx, first, .40, firstColor);
    this.#floorRing(ctx, position, .55 + .22 * Math.exp(-age * 5), color);
    const a = this.#camera.project(first.x, first.y, first.z);
    const b = this.#camera.project(position.x, position.y, position.z);
    const overlap = Math.hypot(a.x - b.x, a.y - b.y) < 44;
    const direction = a.x <= b.x ? 1 : -1;
    this.#badge(ctx, '1', a, overlap ? -direction * 19 : 0, firstColor);
    this.#badge(ctx, '2', b, overlap ? direction * 19 : 0, color);
  }

  #badge(ctx, number, point, offset, color) {
    const x = point.x + offset, y = point.y + 21;
    ctx.beginPath(); ctx.moveTo(point.x, point.y + 4); ctx.lineTo(x, y - 7);
    ctx.lineWidth = 1.4; ctx.strokeStyle = color; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#07333e'; ctx.fill(); ctx.stroke();
    ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.fillText(number, x, y);
  }

  #floorRing(ctx, { x, y }, radius, color) {
    ctx.beginPath();
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16;
      const p = this.#camera.project(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, .035);
      if (i > 0) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = `${color}36`; ctx.fill();
    ctx.strokeStyle = '#07333e'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  }

  #surface(ctx, vertices, color) {
    ctx.beginPath();
    for (const [i, vertex] of vertices.entries()) {
      const p = this.#camera.project(...vertex);
      if (i > 0) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = `${color}45`; ctx.fill();
    ctx.strokeStyle = `${color}4d`; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2.4; ctx.stroke();
  }

  #line(ctx, from, to, color, width) {
    const a = this.#camera.project(from.x, from.y, from.z), b = this.#camera.project(to.x, to.y, to.z);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }

  #contact(ctx, position, color) {
    const p = this.#camera.project(position.x, position.y, position.z);
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#07333e'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  }
}
