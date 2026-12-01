import test from 'node:test';
import assert from 'node:assert/strict';
import BackwallBoast from '../js/BackwallBoast.js';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import ShotSelector from '../js/ShotSelector.js';
import InputManager from '../js/InputManager.js';
import KeyboardController from '../js/KeyboardController.js';
import Player from '../js/Player.js';
import ChargeIndicator from '../js/ChargeIndicator.js';
import Scoreboard from '../js/Scoreboard.js';
import Settings from '../js/Settings.js';

function fixture(end = -1, { height = .5, vertical = 1, speed = 3, running = 4 } = {}) {
  const player = { id: 0, team: 0, x: 0, y: end * 8.2, speed: running, velocity: { x: 0, y: end * running } };
  const ball = new Ball(); ball.place(.72, end * 9.1, height); ball.launch({ x: 0, y: end * speed, z: vertical });
  ball.advance(ball.position, ball.velocity, .3);
  const rules = { lastTeam: 1, bounces: 1, wallRebound: false, service: false };
  const command = { type: 'defense', charge: .05, aim: { x: 0, y: end }, approach: BackwallBoast.capture(player, ball, end) };
  return { player, ball, rules, command, end };
}
const power = ({ player, ball, rules, command, end }) => BackwallBoast.power(player, ball, rules, command, end);

test('a short backward chase tap selects a powered boast before a weak glass rebound at either end', () => {
  for (const end of [-1, 1]) {
    const f = fixture(end), path = new PhysicsWorld(new Court()).predict(f.ball, end, 3.5, 1);
    assert.ok(path.some(point => point.backGlassContacts > 0), 'This ball really will reach the back glass.');
    assert.ok(power(f) > .8);
    const shot = new ShotSelector().choose(f.player, f.ball, f.rules, f.command, end);
    assert.equal(shot.name, 'Contrapared'); assert.ok(shot.velocity.y * end > 0);
    const slower = fixture(end, { running: 1.5 }), soft = new ShotSelector().choose(slower.player, slower.ball, slower.rules, slower.command, end);
    assert.ok(power(slower) < power(f));
    assert.ok(Math.abs(shot.velocity.y) > Math.abs(soft.velocity.y), 'Pre-stop running speed contributes to the actual return.');
  }
});

test('rebound height and time before the second floor bounce distinguish weak and comfortable returns at the same speed', () => {
  for (const end of [-1, 1]) {
    assert.notEqual(power(fixture(end)), null);
    assert.equal(power(fixture(end, { height: 1.9, vertical: 3 })), null, 'A high, rising ball has time to return to the waiting racket.');
    assert.equal(power(fixture(end, { speed: 8 })), null, 'A fast rebound comes back far enough.');
    assert.notEqual(power(fixture(end, { vertical: -1 })), null, 'A ball dying before glass is also unsuitable for waiting.');
  }
});

test('boasts require the first floor bounce, a backward chase, deep position, a short tap and the same incoming shot', () => {
  const changes = [
    f => { f.rules.bounces = 0; }, f => { f.rules.bounces = 2; },
    f => { f.rules.wallRebound = true; }, f => { f.rules.lastTeam = 0; },
    f => { f.rules.result = { type: 'point' }; },
    f => { f.rules.service = true; f.rules.landed = true; f.rules.receiver = 1; },
    f => { f.rules.service = true; f.rules.landed = false; f.rules.receiver = 0; },
    f => { f.command.approach.speed = 0; }, f => { f.command.approach.speed = -4; },
    f => { f.command.approach.y = f.end * 6.4; },
    f => { f.command.approach.y = f.end * 9.3; },
    f => { f.command.charge = .3; }, f => { f.command.charge = .9; },
    f => { f.command.aim.y = -f.end; }, f => { f.command.aim = { x: 1, y: 0 }; },
    f => { f.command.type = 'attack'; }, f => { f.command.type = 'neutral'; },
    f => { delete f.command.approach; },
    f => { f.ball.launch({ x: 0, y: -f.end * 3, z: 1 }); },
    f => { f.command.approach.shotId--; }, f => { f.ball.stop(); }
  ];
  for (const end of [-1, 1]) for (const change of changes) {
    const f = fixture(end); change(f);
    assert.equal(power(f), null, `${end}: ${change}`);
  }
});

function keyboard(end) {
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
  const input = new InputManager(() => {}), controller = new KeyboardController(input);
  const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller });
  const f = fixture(end), context = { ...f, player, phase: 'rally' };
  player.place(0, end * 7.5); input.enabled = true;
  const key = (type, code) => {
    const event = new Event(type, { cancelable: true }); Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
  };
  key('keydown', end > 0 ? 'KeyW' : 'KeyS');
  for (let i = 0; i < 30; i++) player.update(context, 1 / 120, 'balanced');
  return { ...context, input, controller, context, key, update: dt => player.update(context, dt, 'balanced') };
}

test('Space stops immediately, remembers approach speed, previews the boast, and releases it once', () => {
  for (const end of [-1, 1]) {
    const f = keyboard(end), { player, input, controller, key, update } = f;
    const before = { x: player.x, y: player.y }, speed = player.velocity.y * end;
    key('keydown', 'Space'); update(.05);
    assert.equal(player.speed, 0); assert.deepEqual({ x: player.x, y: player.y }, before);
    assert.equal(controller.preview(end).approach.speed, speed);
    const score = new Scoreboard('match'); if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
    const game = { ...f, phase: 'rally', paused: false, players: [player], input, score, settings: new Settings(null) };
    assert.equal(ChargeIndicator.state(game).label, 'GLASS RETURN');
    key('keyup', 'Space'); update(1 / 120);
    const pending = player.pending;
    assert.ok(pending.charge < .1); assert.equal(pending.approach.speed, speed);
    assert.equal(player.speed, 0); assert.deepEqual({ x: player.x, y: player.y }, before);
    assert.equal(new ShotSelector().choose(player, f.ball, f.rules, pending, end).name, 'Contrapared');
    player.consumeShot(); update(1 / 120); assert.equal(player.pending, null);
    assert.equal(ChargeIndicator.state(game), null); controller.dispose(); input.dispose();
  }
});

test('a tap between simulation ticks retains momentum, while a longer backward hold remains a lob', () => {
  for (const end of [-1, 1]) for (const hold of [0, .6]) {
    const f = keyboard(end), { player, controller, input, key, update } = f;
    key('keydown', 'Space');
    if (hold) update(hold);
    key('keyup', 'Space'); update(1 / 120);
    const shot = new ShotSelector().choose(player, f.ball, f.rules, player.pending, end);
    assert.equal(shot.name, hold ? 'Lob' : 'Contrapared');
    assert.equal(player.speed, 0); controller.dispose(); input.dispose();
  }
});

test('focus loss cancels a prepared boast and cannot reuse momentum for a later stationary tap', () => {
  const f = keyboard(-1), { player, controller, input, key, update } = f;
  key('keydown', 'Space'); update(.05);
  assert.ok(controller.preview(-1).approach.speed > 1);
  window.dispatchEvent(new Event('blur')); key('keyup', 'Space'); update(.01);
  assert.equal(player.pending, null);
  key('keydown', 'KeyS'); key('keydown', 'Space'); update(.05); key('keyup', 'Space'); update(.01);
  assert.equal(power({ ...f, command: player.pending }), null);
  controller.dispose(); input.dispose();
});
