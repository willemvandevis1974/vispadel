import test from 'node:test';
import assert from 'node:assert/strict';
import InputManager from '../js/InputManager.js';
import CourtView from '../js/CourtView.js';
import GameLayout from '../js/GameLayout.js';
import Camera from '../js/Camera.js';
import BallRenderer from '../js/BallRenderer.js';
import Player from '../js/Player.js';
import KeyboardController from '../js/KeyboardController.js';

function pointer(target, type, pointerId, clientX = 50, clientY = 50) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, { pointerId: { value: pointerId }, clientX: { value: clientX }, clientY: { value: clientY } });
  target.dispatchEvent(event);
}

function controls(end = -1, rally = true) {
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
  const view = new CourtView(); view.update(true, end);
  const input = new InputManager(() => {}, () => {}, () => rally, view);
  input.enabled = true;
  const target = () => {
    const captured = new Set(), properties = new Map();
    return Object.assign(new EventTarget(), {
      captured, properties, disabled: false,
      setPointerCapture(id) { captured.add(id); }, hasPointerCapture(id) { return captured.has(id); },
      releasePointerCapture(id) { captured.delete(id); pointer(this, 'lostpointercapture', id); },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
      style: { setProperty(key, value) { properties.set(key, value); } }
    });
  };
  const stick = target(), hit = target(); input.bindTouch(stick, { hit });
  return { input, stick, hit, view };
}

test('touch HIT stops and aims attack, defense and neutral at both ends with release-time aim', () => {
  for (const end of [-1, 1]) {
    const { input, stick, hit } = controls(end);
    pointer(stick, 'pointerdown', 1, 50, 9);
    assert.equal(input.poll(.1, end).move.y, -end);
    pointer(hit, 'pointerdown', 2);
    const held = input.poll(.6, end);
    assert.deepEqual(held.move, { x: 0, y: 0 }); assert.equal(held.planted, true);
    assert.equal(input.preview(end).type, 'attack');
    pointer(stick, 'pointermove', 1, 50, 82); assert.equal(input.preview(end).type, 'defense');
    pointer(stick, 'pointermove', 1, 51, 49); assert.equal(input.preview(end).type, 'neutral');
    pointer(stick, 'pointermove', 1, 74, 26); assert.equal(input.preview(end).type, 'attack');
    pointer(hit, 'pointerup', 2);
    pointer(stick, 'pointermove', 1, 50, 91);
    const released = input.poll(.01, end);
    assert.equal(released.shot.type, 'attack'); assert.equal(released.shot.charge, .6);
    assert.ok(released.shot.aim.y * end < 0); assert.ok(Math.abs(released.shot.aim.x) > .7);
    assert.equal(released.planted, true); assert.deepEqual(released.move, { x: 0, y: 0 });
    assert.equal(input.poll(.01, end).shot, null); assert.equal(input.poll(.01, end).move.y, end);
    input.dispose();
  }
});

test('the stick has a reachable neutral and preserves proportional analog movement outside it', () => {
  const { input, stick } = controls();
  pointer(stick, 'pointerdown', 1, 54, 50); assert.deepEqual(input.poll(.1).move, { x: 0, y: 0 });
  pointer(stick, 'pointermove', 1, 66, 50); const partial = input.poll(.1).move.x;
  assert.ok(partial > .15 && partial < .25);
  pointer(stick, 'pointermove', 1, 82, 50);
  const nearerEdge = input.poll(.1).move.x;
  assert.ok(nearerEdge > partial && nearerEdge < 1);
  pointer(stick, 'pointermove', 1, 91, 50); assert.equal(input.poll(.1).move.x, 1);
  pointer(stick, 'pointermove', 1, 91, 9);
  const diagonal = input.poll(.1).move;
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-8);
  pointer(stick, 'pointerup', 1); assert.deepEqual(input.poll(.1).move, { x: 0, y: 0 });
  assert.equal(stick.properties.get('--stick-x'), '0px'); input.dispose();
});

test('unrelated fingers cannot replace the joystick or release another finger\'s charge', () => {
  const { input, stick, hit } = controls();
  pointer(stick, 'pointerdown', 1, 50, 9); pointer(stick, 'pointerdown', 3, 50, 82);
  pointer(stick, 'pointerup', 3); assert.equal(input.poll(.1).move.y, 1);
  pointer(hit, 'pointerdown', 2); input.poll(.4);
  pointer(hit, 'pointerdown', 4); pointer(hit, 'pointerup', 4);
  assert.equal(input.preparing, true); assert.equal(input.poll(.01).shot, null);
  pointer(hit, 'pointerup', 2); assert.equal(input.poll(.01).shot.type, 'attack');
  pointer(stick, 'pointerup', 1); input.dispose();
});

test('interrupting the shot finger cancels the charge while the joystick keeps steering', () => {
  for (const event of ['pointercancel', 'lostpointercapture']) {
    const { input, stick, hit } = controls();
    pointer(stick, 'pointerdown', 1, 50, 18); pointer(hit, 'pointerdown', 2); input.poll(.6);
    pointer(hit, event, 2); pointer(hit, 'pointerup', 2);
    pointer(stick, 'pointermove', 1, 91, 50);
    assert.equal(input.preparing, false);
    assert.equal(input.charge, 0);
    assert.equal(hit.captured.size, 0);
    assert.equal(stick.captured.size, 1);
    const { move, shot } = input.poll(.1);
    assert.deepEqual(move, { x: 1, y: 0 });
    assert.equal(shot, null);
    input.dispose();
  }
});

test('joystick interruption, pause resets and rotation cancel charges, clear captures and never swing later', () => {
  for (const cancel of ['stick cancel', 'lost stick', 'blur', 'rotation', 'pause']) {
    const { input, stick, hit } = controls();
    pointer(stick, 'pointerdown', 1, 50, 18); pointer(hit, 'pointerdown', 2); input.poll(.6);
    if (cancel === 'stick cancel') pointer(stick, 'pointercancel', 1);
    if (cancel === 'lost stick') pointer(stick, 'lostpointercapture', 1);
    if (cancel === 'blur') window.dispatchEvent(new Event('blur'));
    if (cancel === 'rotation') window.dispatchEvent(new Event('orientationchange'));
    if (cancel === 'pause') { input.enabled = false; input.enabled = true; }
    pointer(hit, 'pointerup', 2); pointer(stick, 'pointermove', 1, 82, 50);
    assert.equal(input.preparing, false, cancel); assert.equal(input.touchActive, false, cancel);
    assert.deepEqual(input.poll(.1), { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shot: null }, cancel);
    assert.equal(input.charge, 0); assert.equal(stick.captured.size, 0); assert.equal(hit.captured.size, 0);
    pointer(hit, 'pointerdown', 5); input.poll(.1); pointer(hit, 'pointerup', 5);
    assert.equal(input.poll(.01).shot.type, 'neutral', 'A fresh touch must work after cancellation.');
    input.dispose();
  }
});

test('touch serving retains joystick placement and loft while a hold controls power', () => {
  for (const end of [-1, 1]) {
    const { input, stick, hit } = controls(end, false);
    pointer(stick, 'pointerdown', 1, 74, 26); pointer(hit, 'pointerdown', 2);
    const command = input.poll(.5, end);
    assert.equal(input.preparing, false); assert.ok(Math.abs(command.aim.x) > .7); assert.ok(command.aim.y * end < 0);
    pointer(hit, 'pointerup', 2); const release = input.poll(.01, end);
    assert.equal(release.shot.charge, .5); assert.deepEqual(release.shot.aim, command.aim);
    assert.equal(release.planted, undefined); input.dispose();
  }
});

test('touch preparation stops actual player momentum and stays planted through a buffered swing', () => {
  const { input, stick, hit } = controls();
  const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller: new KeyboardController(input) });
  player.place(0, -5);
  const context = { player, end: -1, phase: 'rally' };
  pointer(stick, 'pointerdown', 1, 82, 50);
  for (let i = 0; i < 30; i++) player.update(context, 1 / 120, 'balanced');
  assert.ok(player.speed > 3);
  const x = player.x;
  pointer(hit, 'pointerdown', 2);
  for (let i = 0; i < 60; i++) player.update(context, 1 / 120, 'balanced');
  assert.equal(player.speed, 0); assert.equal(player.x, x);
  pointer(hit, 'pointerup', 2); player.update(context, 1 / 120, 'balanced');
  assert.equal(player.pending.type, 'neutral'); assert.equal(player.pending.planted, true);
  for (let i = 0; i < 10; i++) player.update(context, 1 / 120, 'balanced');
  assert.equal(player.x, x); player.consumeShot();
  for (let i = 0; i < 10; i++) player.update(context, 1 / 120, 'balanced');
  assert.ok(player.x > x); input.dispose();
});

test('touch footwork starts, reverses and stops in one gameplay step', () => {
  const { input, stick } = controls();
  const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller: new KeyboardController(input) });
  player.place(0, -5);
  const dt = 1 / 120;
  const step = () => player.update({ player, end: -1, phase: 'rally' }, dt, 'balanced');
  for (const ending of ['pointerup', 'pointercancel', 'pointermove']) {
    pointer(stick, 'pointerdown', 1, 66, 50);
    step();
    assert.ok(player.speed > .7 && player.speed < 1.1);
    pointer(stick, 'pointermove', 1, 91, 50);
    step();
    assert.equal(player.velocity.x, 4.4);
    pointer(stick, 'pointermove', 1, 9, 50);
    step();
    assert.equal(player.velocity.x, -4.4);
    const position = player.x;
    pointer(stick, ending, 1);
    for (let i = 0; i < 12; i++) step();
    assert.equal(player.speed, 0);
    assert.equal(player.x, position);
  }
  pointer(stick, 'pointerup', 1);
  const key = new Event('keydown', { cancelable: true });
  Object.defineProperty(key, 'code', { value: 'ArrowRight' });
  window.dispatchEvent(key);
  step();
  assert.ok(Math.abs(player.velocity.x - 4.4 * (1 - Math.exp(-12 * dt))) < 1e-8);
  input.dispose();
});

test('phone camera fills the available space while keeping the enclosure clear of thumb areas and safe-area insets', () => {
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [568, 320]]) {
    for (const insets of [{}, { top: height > width ? 47 : 0, bottom: height > width ? 34 : 21, left: height > width ? 0 : 47, right: height > width ? 0 : 47 }]) {
      const options = { touch: true, insets }, layout = GameLayout.measure(width, height, options);
      assert.equal(layout.phone, true); assert.equal(layout.sideRails, false);
      assert.equal(layout.viewport.y, (insets.top ?? 0) + 4, 'Gameplay must not reserve a header strip.');
      const area = layout.viewport, camera = new Camera(); camera.resize(width, height, options);
      camera.update({ x: 4, y: 9, z: 5 }, 10, false);
      for (const x of [-5.1, 5.1]) for (const y of [-10.1, 10.1]) for (const z of [0, 4.2, 6.2]) {
        const p = camera.project(x, y, z);
        assert.ok(p.x >= area.x - .1 && p.x <= area.x + area.width + .1 && p.y >= area.y - .1 && p.y <= area.y + area.height + .1,
          JSON.stringify({ width, height, insets, p, area }));
      }
      if (layout.portrait) assert.ok(area.y + area.height < layout.controls.y);
      assert.ok(new BallRenderer(camera).radiusAt({ x: 0, y: 9, z: .3 }) >= 3.5);
      assert.ok(camera.project(0, -8, 0).y > camera.project(0, 0, 0).y);
    }
  }
});

test('desktop and tablet sizes keep desktop framing, and touch capability alone does not change it', () => {
  for (const [width, height] of [[1440, 768], [1920, 1080], [768, 1024]]) {
    const before = new Camera(), after = new Camera(); before.resize(width, height); after.resize(width, height, { touch: true });
    before.update({ x: 2, y: -6, z: 3 }, 10, false); after.update({ x: 2, y: -6, z: 3 }, 10, false);
    assert.equal(GameLayout.measure(width, height, { touch: true }).phone, false);
    for (const point of [[0, 0, 0], [-5, -10, 4], [5, 10, 0]]) assert.deepEqual(after.project(...point), before.project(...point));
  }
  for (const [width, height] of [[390, 844], [844, 390]]) assert.equal(GameLayout.measure(width, height).phone, false);
});

test('portrait framing gives the actual court most of the phone screen without a header', () => {
  const camera = new Camera(); camera.resize(390, 844, { touch: true });
  camera.update({ x: 0, y: 0, z: 1 }, 10, false);
  const points = [];
  for (const x of [-5, 5]) for (const y of [-10, 10]) for (const z of [0, 4]) points.push(camera.project(x, y, z));
  const width = Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x));
  const height = Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y));
  assert.ok(width > 340 && height > 550, JSON.stringify({ width, height }));
});
