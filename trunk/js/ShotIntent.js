import Court from './Court.js';

/** Shared interpretation of directional shots and deliberate own-glass returns. */
export default class ShotIntent {
  static DIRECTION_THRESHOLD = .35;
  static WALL_DISTANCE = 1.5;
  static WALL_CHARGE = .65;

  static fromDirection(aim, end) {
    const backward = aim.y * end;
    return backward > this.DIRECTION_THRESHOLD ? 'defense' :
      backward < -this.DIRECTION_THRESHOLD ? 'attack' : 'neutral';
  }

  static isWallReturn(player, command, end) {
    return command.type === 'defense' && player.y * end >= Court.HALF_LENGTH - this.WALL_DISTANCE &&
      command.charge >= this.WALL_CHARGE && command.aim.y * end > this.DIRECTION_THRESHOLD;
  }
}
