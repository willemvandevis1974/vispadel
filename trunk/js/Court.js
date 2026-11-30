export default class Court {
  static WIDTH = 10;
  static LENGTH = 20;
  static HALF_WIDTH = 5;
  static HALF_LENGTH = 10;
  static SERVICE_LINE = 6.95;
  static BALL_RADIUS = 0.033;
  static laneBounds(lane, end) {
    return -end * lane > 0 ? { min: 0.22, max: 4.66 } : { min: -4.66, max: -0.22 };
  }
  static laneCenter(lane, end) { return -end * lane * 2.35; }

  netHeight(x) { return 0.88 + 0.04 * Math.min(1, Math.abs(x) / 5); }
  endForY(y) { return y < 0 ? -1 : 1; }
  wallAt(axis, y, z) {
    // FIP enclosure variant: 3 m back glass + 1 m fence; 4 m long side glass.
    const glass = axis === 'y' || Math.abs(y) >= 6;
    return { material: glass && z <= 3 ? 'glass' : 'fence', height: axis === 'y' ? 4 : (Math.abs(y) >= 6 ? 4 : 3) };
  }
  isServiceBox(x, y, serverEnd, serverX) {
    return y * serverEnd <= 0 && Math.abs(y) <= Court.SERVICE_LINE + Court.BALL_RADIUS &&
      x * Math.sign(serverX) <= Court.BALL_RADIUS && Math.abs(x) <= 5 + Court.BALL_RADIUS;
  }
  containsPlayer(x, y, end) { return Math.abs(x) <= 4.65 && y * end >= 0.38 && Math.abs(y) <= 9.65; }
}
