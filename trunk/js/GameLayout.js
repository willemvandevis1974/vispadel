import MathUtils from './MathUtils.js';

/** Shared geometry for the court viewport and its side information areas. */
export default class GameLayout {
  static measure(width, height) {
    const sideRails = width >= 900 || width / height >= 1.4;
    const padding = sideRails ? MathUtils.clamp(width * .016, 10, 24) : 8;
    const leftRail = sideRails ? MathUtils.clamp(width * .16, 144, 240) : 0;
    const rightRail = sideRails ? MathUtils.clamp(width * .105, 76, 150) : 0;
    const viewport = { x: leftRail + padding, y: padding / 2,
      width: width - leftRail - rightRail - padding * 2, height: height - padding };
    const welcomeLeft = width > height * 1.25 ? Math.min(Math.max(width * .33, 330), width - rightRail - padding - 150) : padding;
    const welcome = { x: welcomeLeft, y: viewport.y,
      width: Math.max(150, width - welcomeLeft - rightRail - padding), height: viewport.height };
    return { viewport, welcome, padding, sideRails, compact: leftRail < 195,
      left: { x: padding, width: sideRails ? leftRail - padding : 106 },
      right: { x: width - (sideRails ? rightRail : 70) + padding / 2,
        width: sideRails ? rightRail - padding * 1.5 : 58 } };
  }
}
