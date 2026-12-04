import test from 'node:test';
import assert from 'node:assert/strict';
import AudioManager from '../js/AudioManager.js';
import Settings from '../js/Settings.js';
import harness from './helpers/game-harness.js';

function audioHarness(t) {
  const originalWindow = globalThis.window, originalFetch = globalThis.fetch;
  const sources = [], pans = [];
  const gain = () => ({ value: 1, setTargetAtTime() {} });
  const node = fields => ({ connect() {}, disconnect() {}, ...fields });
  class Context {
    state = 'running'; currentTime = 0; destination = {};
    createGain() { return node({ gain: gain() }); }
    createBiquadFilter() { return node({ frequency: gain(), Q: gain() }); }
    createStereoPanner() {
      const pan = { value: 0, setValueAtTime(value) { this.value = value; },
        linearRampToValueAtTime(value, time) { this.ramp = { value, time }; } };
      pans.push(pan);
      return node({ pan });
    }
    createBufferSource() {
      const source = node({ playbackRate: gain(), loop: false, starts: 0, stops: 0,
        start() { this.starts++; }, stop() { this.stops++; this.onended?.(); } });
      sources.push(source); return source;
    }
    async decodeAudioData(data) { return { data, duration: 1 }; }
    async resume() {} close() {}
  }
  globalThis.window = { AudioContext: Context };
  globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => String(url) });
  const settings = new Settings(null), audio = new AudioManager(settings);
  t.after(() => { audio.dispose(); globalThis.window = originalWindow; globalThis.fetch = originalFetch; });
  return { audio, settings, sources, pans };
}

test('ambience stays silent while gameplay cues remain available', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { audio, settings, sources } = audioHarness(t);
  await Promise.all([audio.start(), audio.start()]);
  for (const name of ['ocean', 'bubble', 'water-stream', 'fish-pass']) {
    assert.ok(!audio.loaded.includes(name));
    audio.play(name);
  }
  t.mock.timers.tick(20000);
  assert.equal(sources.length, 0);

  audio.pause();
  audio.resume();
  settings.set('sound', false);
  settings.set('sound', true);
  t.mock.timers.tick(20000);
  assert.equal(sources.length, 0);

  for (const name of ['racket', 'bounce', 'point']) {
    audio.play(name);
    assert.ok(sources.at(-1)?.buffer.data.endsWith(`/${name}.mp3`));
    assert.equal(sources.at(-1).starts, 1);
  }
});

test('sidewall contact uses the backwall double-pop at a distinct higher pitch and respects sound settings', async t => {
  const { audio, settings, sources } = audioHarness(t);
  await audio.start();
  for (let i = 0; i < 20; i++) {
    audio.play('boast', -3, .8); const back = sources.at(-1);
    audio.play('sidewall-boast', 3, .8); const side = sources.at(-1);
    assert.equal(side.buffer, back.buffer, 'Both cues use the decoded double-pop sample.');
    assert.ok(side.buffer.data.endsWith('/boast.mp3'));
    assert.equal(side.starts, 1);
    assert.ok(back.playbackRate.value >= .96 && back.playbackRate.value <= 1.04);
    assert.ok(side.playbackRate.value >= 1.35 * .96 && side.playbackRate.value <= 1.35 * 1.04);
    assert.ok(side.playbackRate.value > back.playbackRate.value, 'Pitch ranges never overlap.');
  }
  const count = sources.length;
  settings.set('sound', false); audio.play('sidewall-boast'); assert.equal(sources.length, count);
  settings.set('sound', true); audio.pause(); audio.play('sidewall-boast'); assert.equal(sources.length, count);
});

test('attack and defense use different racket cues that both get louder with power', t => {
  const sounds = [];
  t.mock.method(AudioManager.prototype, 'play', (name, x, gain) => {
    if (name === 'racket' || name === 'defense') sounds.push({ name, gain });
  });
  for (const [family, cue, swings] of [
    ['attack', 'racket', [[.05, 'Forehand'], [.5, 'Forehand'], [.95, 'Forehand']]],
    ['defense', 'defense', [[.05, 'Chiquita'], [.35, 'Lob'], [.95, 'Lob']]]
  ]) {
    const gains = [];
    for (const [hold, shotName] of swings) {
      const { game, key, advance } = harness();
      try {
        game.start(); key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
        game.ball.stop();
        const end = game.score.end(0), player = game.players[0];
        player.place(0, end * 5);
        const direction = family === 'attack' ? -end : end;
        const arrow = direction * game.viewSign > 0 ? 'ArrowUp' : 'ArrowDown';
        key('keydown', 'Space'); key('keydown', arrow); advance(hold);
        game.rules.beginServe({ id: 2, team: 1 }, -2.5, 0); game.rules.floor(.72, end * 5);
        game.ball.place(.72, end * 5, 1.1); game.ball.launch({ x: 0, y: 0, z: 0 });
        game.ball.advance(game.ball.position, game.ball.velocity, .2);
        sounds.length = 0;
        key('keyup', 'Space'); advance(.05);
        assert.equal(game.lastShot?.name, shotName);
        assert.deepEqual(sounds.map(sound => sound.name), [cue]);
        gains.push(sounds[0].gain);
      } finally { game.dispose(); }
    }
    const [soft, medium, hard] = gains;
    assert.ok(medium > soft && hard > medium * 1.4 && hard > soft * 2,
      JSON.stringify({ family, gains }));
  }
});

test('surface sounds respond to speed into the surface, even on a glancing rebound', t => {
  const gains = new Map();
  t.mock.method(AudioManager.prototype, 'play', (name, x, gain) => gains.set(name, gain));
  for (const [sound, position, incoming] of [
    ['bounce', [0, -5, .04], speed => ({ x: 0, y: -16, z: -speed })],
    ['glass', [0, -9.95, 1.5], speed => ({ x: 16, y: -speed, z: 0 })],
    ['fence', [4.96, -3, 1.5], speed => ({ x: speed, y: -16, z: 0 })],
    ['net', [0, .01, .5], speed => ({ x: 16, y: -speed, z: 0 })]
  ]) {
    const levels = [];
    for (const speed of [2, 8]) {
      const { game, key, advance } = harness();
      try {
        game.start(); key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
        game.rules.beginServe({ id: 0, team: 0 }, 2.5, 2); game.rules.floor(-2, 5);
        game.rules.hit({ id: 2, team: 1 }, { y: 5 });
        game.ball.place(...position); game.ball.launch(incoming(speed));
        gains.clear(); advance(.05); levels.push(gains.get(sound));
      } finally { game.dispose(); }
    }
    assert.ok(levels[1] > levels[0] * 2, JSON.stringify({ sound, levels }));
  }
});

test('a scored point plays the winning or losing chime from the local team perspective at either end', t => {
  const chimes = [];
  t.mock.method(AudioManager.prototype, 'play', name => {
    if (name === 'point' || name === 'point-loss') chimes.push(name);
  });
  for (const end of [-1, 1]) for (const winner of [0, 1]) {
    const { game, key, advance } = harness();
    try {
      game.start(); key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
      if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
      assert.equal(game.score.end(0), end);
      const receivingY = game.score.end(1 - winner) * 5;
      game.rules.beginServe(game.players[winner * 2], 2.5, (1 - winner) * 2);
      game.rules.floor(-2, receivingY);
      game.ball.place(-2, receivingY, .04); game.ball.launch({ x: 0, y: 0, z: -1 });
      chimes.length = 0;
      advance(.2);
      assert.equal(game.message?.detail, 'Double bounce');
      assert.deepEqual(chimes, [winner === 0 ? 'point' : 'point-loss']);
    } finally { game.dispose(); }
  }
});
