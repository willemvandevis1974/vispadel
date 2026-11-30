import test from 'node:test';
import assert from 'node:assert/strict';
import FishNames from '../js/FishNames.js';
import MathUtils from '../js/MathUtils.js';

test('each draw uses distinct names from the twelve requested fish names', () => {
  const expected = ['WillemVis', 'WillemHoef', 'Wim', 'Francien', 'Rianne', 'Niels',
    'Pim', 'Pieter', 'Albert', 'Joris', 'Melvin', 'Hans'];
  assert.deepEqual(FishNames.ALL, expected);
  const seen = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const roster = FishNames.draw(4, MathUtils.seeded(seed));
    assert.equal(roster.length, 4);
    assert.equal(new Set(roster).size, 4);
    for (const name of roster) { assert.ok(expected.includes(name)); seen.add(name); }
  }
  assert.equal(seen.size, 12);
  assert.deepEqual(FishNames.ALL, expected, 'Drawing names must leave the pool intact.');
});

test('a full roster uses every available name exactly once and rejects oversized rosters', () => {
  assert.deepEqual(FishNames.draw(12, MathUtils.seeded(42)).sort(), [...FishNames.ALL].sort());
  assert.throws(() => FishNames.draw(13), RangeError);
});
