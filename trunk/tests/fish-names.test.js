import test from 'node:test';
import assert from 'node:assert/strict';
import Settings from '../js/Settings.js';

test('a player name is optional in existing settings and persists across reloads', () => {
  const saved = new Map([['deep-court.settings.v1', JSON.stringify({ playerSide: 'left' })]]);
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const settings = new Settings(storage);
  assert.equal(settings.get('playerName'), '');
  settings.set('playerName', '  Marée Bleue  ');
  const reloaded = new Settings(storage);
  assert.equal(reloaded.get('playerName'), 'Marée Bleue');
  assert.equal(reloaded.get('playerSide'), 'left');

  for (const invalid of [42, 'x'.repeat(Settings.PLAYER_NAME_LIMIT + 1), 'First\nLast']) {
    reloaded.set('playerName', invalid);
    assert.equal(reloaded.get('playerName'), 'Marée Bleue');
  }
  reloaded.set('playerName', '   ');
  assert.equal(new Settings(storage).get('playerName'), '');
});
