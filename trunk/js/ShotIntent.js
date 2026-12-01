/** Shared interpretation of directional shots relative to the net. */
export default class ShotIntent {
  static DIRECTION_THRESHOLD = .35;

  static fromDirection(aim, end) {
    const backward = aim.y * end;
    return backward > this.DIRECTION_THRESHOLD ? 'defense' :
      backward < -this.DIRECTION_THRESHOLD ? 'attack' : 'neutral';
  }
}
