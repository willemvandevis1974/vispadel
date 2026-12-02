import test from 'node:test';
import assert from 'node:assert/strict';
import ChargeIndicator from '../js/ChargeIndicator.js';
import InputManager from '../js/InputManager.js';
import KeyboardController from '../js/KeyboardController.js';
import Player from '../js/Player.js';
import Ball from '../js/Ball.js';
import Scoreboard from '../js/Scoreboard.js';
import Settings from '../js/Settings.js';
import ShotSelector from '../js/ShotSelector.js';
import ServePlanner from '../js/ServePlanner.js';
import Camera from '../js/Camera.js';

function charging(end = -1, type = 'attack', charge = .6) {
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
  const input = new InputManager(() => {}), settings = new Settings(null), score = new Scoreboard('match');
  if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
  const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller: new KeyboardController(input) });
  player.place(0, end * 5); input.enabled = true;
  const ball = new Ball(); ball.place(.72, player.y, 2.3); ball.launch({ x: 0, y: 0, z: 0 });
  ball.advance(ball.position, ball.velocity, .3);
  const game = { phase: 'rally', paused: false, players: [player], score, settings, input, ball,
    rules: { service: false, lastTeam: 1, bounces: 1, wallRebound: false } };
  const key = (eventType, code) => {
    const event = new Event(eventType, { cancelable: true }); Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
  };
  key('keydown', 'Space');
  if (type !== 'neutral') key('keydown', (type === 'attack' ? -end : end) > 0 ? 'KeyW' : 'KeyS');
  input.poll(charge, end);
  return { game, input, player, key };
}

test('the player charge ring follows keyboard intent and lights its smash notch only for an actual high-ball smash', () => {
  for (const end of [-1, 1]) for (const [type, color, stroke] of [
    ['attack', '#fdbd83', 'Smash'], ['neutral', '#e4f38c', 'Bandeja'], ['defense', '#a5dbe9', 'Lob']
  ]) {
    const { game, input, player, key } = charging(end, type);
    const indicator = ChargeIndicator.state(game);
    assert.equal(indicator.player, player); assert.equal(indicator.charge, .6);
    assert.equal(indicator.type, type); assert.equal(indicator.color, color);
    assert.equal(indicator.ready, type === 'attack'); assert.equal(indicator.threshold, type === 'attack' ? .42 : null);
    const shot = new ShotSelector().choose(player, game.ball, game.rules, input.preview(end), end);
    assert.equal(shot.name, stroke);
    key('keyup', 'Space'); assert.equal(ChargeIndicator.state(game), null, 'Release hides the ring immediately.');
    input.dispose();
  }
});

test('the smash-ready glow stays off for low, distant, glass-return, friendly and unreturnable balls', () => {
  for (const change of [
    game => { game.ball.place(.72, -5, 1); },
    game => { game.ball.place(.72, -5, 3.5); },
    game => { game.ball.place(4, -5, 2.3); },
    game => { game.rules.wallRebound = true; },
    game => { game.rules.lastTeam = 0; },
    game => { game.rules.service = true; game.rules.receiver = 1; game.rules.landed = true; },
    game => { game.rules.service = true; game.rules.receiver = 0; game.rules.landed = false; }
  ]) {
    const { game, input } = charging(); change(game);
    assert.equal(ChargeIndicator.state(game).ready, false); input.dispose();
  }
  const { game, input } = charging(-1, 'attack', .4);
  assert.equal(ChargeIndicator.state(game).ready, false); input.dispose();
});

test('a keyboard Rulo has a visible cue that agrees with contact and the smash charge boundary', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const charge of [.24, .3, .42, .43]) {
      const { game, input, player, key } = charging(end, 'attack', charge);
      key('keydown', side > 0 ? 'KeyD' : 'KeyA');
      const indicator = ChargeIndicator.state(game);
      const shot = new ShotSelector().choose(player, game.ball, game.rules, input.preview(end), end);
      assert.equal(indicator.ruloReady, shot.name === 'Rulo');
      if (indicator.ruloReady) {
        assert.equal(indicator.hint, 'Rulo ready'); assert.equal(indicator.threshold, ShotSelector.RULO.charge);
        const labels = [], ctx = new Proxy({ fillText(text) { labels.push(text); } }, { get: (target, key) => target[key] ?? (() => {}) });
        ChargeIndicator.draw(ctx, { project: () => ({ x: 100, y: 100, scale: 50 }) }, indicator);
        assert.deepEqual(labels, ['RULO']);
        game.ball.place(.72, player.y, 1); assert.equal(ChargeIndicator.state(game).ruloReady, false);
      }
      input.dispose();
    }
  }
  for (const change of [
    game => { game.ball.place(4, -5, 2.3); },
    game => { game.ball.place(.72, -5, 3.5); },
    game => { game.rules.wallRebound = true; },
    game => { game.rules.lastTeam = 0; },
    game => { game.rules.service = true; game.rules.landed = false; }
  ]) {
    const { game, input, key } = charging(-1, 'attack', .3); key('keydown', 'KeyD'); change(game);
    assert.equal(ChargeIndicator.state(game).ruloReady, false); input.dispose();
  }
});

test('stroke names remain available during aiming before the ball is within contact reach', () => {
  for (const end of [-1, 1]) for (const [type, charge, sideways, stroke] of [
    ['attack', .1, true, 'Víbora'], ['attack', .3, true, 'Rulo'],
    ['attack', .6, true, 'Smash'], ['neutral', .6, false, 'Bandeja'], ['defense', .6, false, 'Lob']
  ]) {
    const { game, input, player, key } = charging(end, type, charge);
    if (sideways) key('keydown', 'KeyD');
    game.ball.place(.72, end * 2, 2.3); game.ball.launch({ x: 0, y: end * 3, z: 0 });
    const before = game.ball.snapshot(), intent = input.preview(end);
    const selector = new ShotSelector(23), unpreviewed = new ShotSelector(23);
    for (let frame = 0; frame < 5; frame++) {
      const state = ChargeIndicator.state(game);
      assert.equal(state.stroke, stroke); assert.equal(state.shotLabel, stroke.toUpperCase());
      assert.equal(state.ready, false); assert.equal(state.ruloReady, false);
    }
    assert.deepEqual(game.ball.snapshot(), before);
    assert.deepEqual(selector.choose(player, game.ball, game.rules, intent, end),
      unpreviewed.choose(player, game.ball, game.rules, intent, end), 'Previewing must not consume shot randomness.');
    input.dispose();
  }
});

test('qualifying finish opportunities show a distinct por tres/cuatro indicator using the actual shot threshold', () => {
  for (const end of [-1, 1]) for (const side of [-1, 0, 1]) {
    const { game, input, player, key } = charging(end, 'attack', .8);
    player.place(0, end * 1.6); game.ball.place(.95, player.y, 2.6);
    game.ball.launch({ x: 0, y: 0, z: 0 }); game.ball.advance(game.ball.position, game.ball.velocity, .3);
    key('keydown', 'Space'); key('keydown', end < 0 ? 'KeyW' : 'KeyS'); input.poll(.8, end);
    if (side) key('keydown', side < 0 ? 'KeyA' : 'KeyD');
    const indicator = ChargeIndicator.state(game), command = input.preview(end);
    const shot = new ShotSelector().choose(player, game.ball, game.rules, command, end);
    assert.equal(indicator.finishReady, true); assert.equal(indicator.color, '#7cf4ce');
    assert.equal(indicator.hint, `${side ? 'Por tres' : 'Por cuatro'} ready`);
    assert.equal(indicator.threshold, ShotSelector.shotTuning(player, game.ball).finish.charge);
    assert.equal(shot.finish, side ? 'Por tres' : 'Por cuatro');
    assert.deepEqual(ChargeIndicator.state(game), indicator, 'Drawing the indicator must not reroll the opportunity.');
    const labels = [], ctx = new Proxy({ fillText(text) { labels.push(text); } }, { get: (target, key) => target[key] ?? (() => {}) });
    ChargeIndicator.draw(ctx, { project: () => ({ x: 100, y: 100, scale: 50 }) }, indicator);
    assert.deepEqual(labels, [indicator.finishKind.toUpperCase()]);
    input.dispose();
  }
});

test('the finish indicator follows the expanded Medium and Easy distance and updates immediately with difficulty', () => {
  for (const end of [-1, 1]) for (const depth of [2.6, 3]) {
    const { game, input, player, key } = charging(end, 'attack', .9);
    player.place(0, end * depth); game.ball.place(.95, player.y, 3);
    game.ball.launch({ x: 0, y: 0, z: 0 }); game.ball.advance(game.ball.position, game.ball.velocity, .3);
    key('keydown', 'Space'); key('keydown', end < 0 ? 'KeyW' : 'KeyS'); input.poll(.9, end);
    for (const difficulty of ['easy', 'medium', 'hard', 'easy']) {
      game.settings.set('aiDifficulty', difficulty);
      const indicator = ChargeIndicator.state(game);
      const shot = new ShotSelector().choose(player, game.ball, game.rules, input.preview(end), end, 'balanced', { difficulty });
      assert.equal(indicator.finishReady, difficulty !== 'hard');
      assert.equal(Boolean(shot.finish), indicator.finishReady);
    }
    input.dispose();
  }
});

test('Easy readiness and the actual contact limit agree above the old height ceiling', () => {
  const { game, input, player, key } = charging(-1, 'attack', .9);
  player.place(0, -2.7); game.ball.place(.95, -2.7, 3.7);
  game.ball.launch({ x: 0, y: 0, z: 0 }); game.ball.advance(game.ball.position, game.ball.velocity, .3);
  key('keydown', 'Space'); key('keydown', 'KeyW'); input.poll(.9, -1);
  const command = input.preview(-1);
  for (const difficulty of ['easy', 'medium', 'hard']) {
    game.settings.set('aiDifficulty', difficulty);
    assert.equal(ChargeIndicator.state(game).finishReady, difficulty === 'easy');
    assert.equal(ChargeIndicator.state(game).ready, difficulty === 'easy');
    const ceiling = ShotSelector.contactHeightLimit(player, game.ball, game.rules, command, -1, 23, difficulty);
    assert.equal(game.ball.z <= ceiling, difficulty === 'easy');
  }
  game.settings.set('aiDifficulty', 'easy'); game.ball.place(.95, -2.7, 4.2);
  assert.equal(ChargeIndicator.state(game).finishReady, false); input.dispose();
});

test('serve power uses the safe-charge notch and turns coral on overcharge, then disappears on release', () => {
  const { game, input, key } = charging(-1, 'neutral', .6), planner = new ServePlanner();
  game.phase = 'serve'; game.serveToss = -1; planner.reset(2.65, -1);
  Object.defineProperty(game, 'servePreview', { get() {
    planner.setPower(input.charge);
    return { server: 0, ...planner.preview({ x: 2.3, y: -8.05, z: .657 }) };
  } });
  const safe = ChargeIndicator.state(game);
  assert.equal(safe.type, 'serve'); assert.equal(safe.threshold, .72); assert.equal(safe.overhit, false);
  input.poll(.3); const overhit = ChargeIndicator.state(game);
  assert.equal(overhit.overhit, true); assert.equal(overhit.color, '#efa781'); assert.equal(overhit.label, 'OVERHIT RISK');
  key('keyup', 'Space'); assert.equal(ChargeIndicator.state(game), null); input.dispose();
});

test('the charge ring is hidden for interruptions, nonplaying screens and another player serving', () => {
  for (const change of [
    game => { game.paused = true; }, game => { game.phase = 'ready'; }, game => { game.phase = 'point'; },
    game => { game.phase = 'finished'; }, game => { game.input.reset(); },
    game => { game.phase = 'serve'; game.serveToss = -1; game.servePreview = { server: 2 }; }
  ]) {
    const { game, input } = charging(); change(game); assert.equal(ChargeIndicator.state(game), null); input.dispose();
  }
});

test('the power arc stays anchored to the fish and fills by charge without moving its position', () => {
  const { game, input } = charging(), camera = new Camera();
  camera.resize(1440, 768); camera.update(game.ball, 10, false, false);
  const indicator = ChargeIndicator.state(game), strokes = [], translations = [], before = game.players[0].snapshot();
  let path = null;
  const ctx = new Proxy({
    translate(x, y) { translations.push([x, y]); }, beginPath() { path = null; },
    ellipse(...args) { path = args; }, stroke() { strokes.push({ path, color: ctx.strokeStyle, glow: ctx.shadowBlur }); }
  }, { get: (object, key) => object[key] ?? (() => {}) });
  ChargeIndicator.draw(ctx, camera, indicator);
  const anchor = camera.project(indicator.player.x, indicator.player.y, .05);
  assert.deepEqual(translations[0], [anchor.x, anchor.y]);
  const fill = strokes.find(stroke => stroke.color === '#fdbd83');
  assert.ok(fill?.path); assert.ok(Math.abs((fill.path[6] - fill.path[5]) / (2 * Math.PI) - .6) < 1e-9);
  assert.ok(strokes.some(stroke => stroke.color === '#fffde6' && stroke.glow === 9));
  assert.deepEqual(game.players[0].snapshot(), before); input.dispose();
});
