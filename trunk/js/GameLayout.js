import MathUtils from './MathUtils.js';

/** Shared geometry for the court viewport and its side information areas. */
export default class GameLayout {
  static deviceOptions() {
    const touch = Boolean(globalThis.window?.matchMedia?.('(pointer: coarse)').matches);
    const probe = globalThis.document?.getElementById?.('safe-area-probe');
    const style = probe && globalThis.getComputedStyle?.(probe);
    const insets = style ? { top: parseFloat(style.paddingTop) || 0, bottom: parseFloat(style.paddingBottom) || 0,
      left: parseFloat(style.paddingLeft) || 0, right: parseFloat(style.paddingRight) || 0 } : {};
    return { touch, insets };
  }

  static measure(width, height, { touch = false, insets = {} } = {}) {
    const phone = touch && Math.min(width, height) <= 600;
    if (phone) {
      const { top = 0, bottom = 0, left = 0, right = 0 } = insets;
      const portrait = height >= width;
      const header = portrait ? 82 : 54;
      const controlsHeight = portrait ? MathUtils.clamp(height * .19, 136, 176) : height - top - bottom - header;
      const controls = { x: left + 12, y: portrait ? height - bottom - controlsHeight : top + header,
        width: width - left - right - 24, height: controlsHeight };
      const viewport = portrait ? { x: left + 8, y: top + header + 8,
        width: width - left - right - 16, height: Math.max(100, controls.y - top - header - 20) } :
        { x: left + 126, y: top + header, width: Math.max(100, width - left - right - 252),
          height: Math.max(100, height - top - bottom - header - 10) };
      return { phone, portrait, viewport, welcome: { ...viewport }, controls, insets: { top, bottom, left, right },
        padding: 12, sideRails: false, compact: true,
        left: { x: left + 12, width: width - left - right - 156 }, right: { x: width - right - 132, width: 120 } };
    }
    const sideRails = width >= 900 || width / height >= 1.4;
    const padding = sideRails ? MathUtils.clamp(width * .016, 10, 24) : 8;
    const leftRail = sideRails ? MathUtils.clamp(width * .16, 144, 240) : 0;
    const rightRail = sideRails ? MathUtils.clamp(width * .105, 76, 150) : 0;
    const viewport = { x: leftRail + padding, y: padding / 2,
      width: width - leftRail - rightRail - padding * 2, height: height - padding };
    const welcomeLeft = width > height * 1.25 ? Math.min(Math.max(width * .33, 330), width - rightRail - padding - 150) : padding;
    const welcome = { x: welcomeLeft, y: viewport.y,
      width: Math.max(150, width - welcomeLeft - rightRail - padding), height: viewport.height };
    return { phone: false, viewport, welcome, padding, sideRails, compact: leftRail < 195,
      left: { x: padding, width: sideRails ? leftRail - padding : 106 },
      right: { x: width - (sideRails ? rightRail : 70) + padding / 2,
        width: sideRails ? rightRail - padding * 1.5 : 58 } };
  }
}
