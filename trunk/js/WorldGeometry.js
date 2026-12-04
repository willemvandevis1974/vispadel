/** Interleaved position and color data for the court's small WebGL scene. */
export default class WorldGeometry {
  vertices = [];

  triangle(a, b, c, colorA, colorB = colorA, colorC = colorA) {
    this.vertices.push(...a, ...colorA, ...b, ...colorB, ...c, ...colorC);
  }

  quad(a, b, c, d, color) {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  ground(x0, y0, x1, y1, z, color) {
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], color);
  }

  beam(a, b, width, color) {
    const [dx, dy, dz] = b.map((coordinate, i) => coordinate - a[i]);
    const horizontal = Math.hypot(dx, dy), length = Math.hypot(horizontal, dz);
    if (!length) return;
    const side = horizontal ? [-dy / horizontal, dx / horizontal, 0] : [1, 0, 0];
    const other = [dy * side[2] - dz * side[1], dz * side[0] - dx * side[2], dx * side[1] - dy * side[0]]
      .map(value => value / length);
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    const end = point => corners.map(([s, t]) => point.map((value, i) => value + width * .5 * (s * side[i] + t * other[i])));
    const start = end(a), finish = end(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(start[i], start[j], finish[j], finish[i], color);
    }
    this.quad(...start, color);
    this.quad(...finish, color);
  }

  ellipsoid([x, y, z], [rx, ry, rz], color, yaw = 0, detail = 8) {
    const cosine = Math.cos(yaw), sine = Math.sin(yaw), rows = Math.ceil(detail / 2);
    const rings = [];
    for (let row = 0; row <= rows; row++) {
      const latitude = Math.PI * row / rows, ring = [];
      for (let i = 0; i < detail; i++) {
        const longitude = 2 * Math.PI * i / detail;
        const a = Math.sin(latitude) * Math.cos(longitude), b = Math.sin(latitude) * Math.sin(longitude), c = Math.cos(latitude);
        const light = .81 + .19 * (.45 * a - .38 * b + .81 * c);
        ring.push({ position: [x + a * rx * cosine - b * ry * sine, y + a * rx * sine + b * ry * cosine, z + c * rz],
          color: [color[0] * light, color[1] * light, color[2] * light, color[3]] });
      }
      rings.push(ring);
    }
    for (let row = 0; row < rows; row++) for (let i = 0; i < detail; i++) {
      const j = (i + 1) % detail;
      const a = rings[row][i], b = rings[row][j], c = rings[row + 1][j], d = rings[row + 1][i];
      this.triangle(a.position, b.position, c.position, a.color, b.color, c.color);
      this.triangle(a.position, c.position, d.position, a.color, c.color, d.color);
    }
  }

  ring(x, y, z, radius, width, color) {
    for (let i = 0; i < 28; i++) {
      const a = i * Math.PI / 14, b = (i + 1) * Math.PI / 14;
      const point = (angle, distance) => [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, z];
      this.quad(point(a, radius), point(b, radius), point(b, radius - width), point(a, radius - width), color);
    }
  }
}
