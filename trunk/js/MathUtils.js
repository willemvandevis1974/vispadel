export default class MathUtils {
  static clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  static lerp(a, b, t) { return a + (b - a) * t; }
  static damp(a, b, speed, dt) { return this.lerp(a, b, 1 - Math.exp(-speed * dt)); }
  static distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  static normalize(x, y) { const d = Math.hypot(x, y); return d > 1 ? { x: x / d, y: y / d } : { x, y }; }
  static seeded(seed = 127) {
    return () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
  }
}
