export default class FishNames {
  static ALL = Object.freeze(['WillemVis', 'WillemHoef', 'Wim', 'Francien', 'Rianne', 'Niels',
    'Pim', 'Pieter', 'Albert', 'Joris', 'Melvin', 'Hans']);
  static draw(count = 4, random = Math.random) {
    if (!Number.isInteger(count) || count < 0 || count > this.ALL.length) throw new RangeError('Choose up to twelve fish names.');
    const pool = [...this.ALL];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }
}
