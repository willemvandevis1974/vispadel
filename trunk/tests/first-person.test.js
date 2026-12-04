import test from 'node:test';
import assert from 'node:assert/strict';
import FirstPersonCamera from '../js/FirstPersonCamera.js';
import CourtView from '../js/CourtView.js';
import InputManager from '../js/InputManager.js';
import InterceptionPlanner from '../js/InterceptionPlanner.js';
import Settings from '../js/Settings.js';
import harness from './helpers/game-harness.js';

test('first person is opt-in and persists', () => {
  let saved;
  const storage = { getItem: () => saved, setItem: (_key, value) => { saved = value; } };
  const settings = new Settings(storage);
  assert.equal(settings.get('firstPerson'), false);
  settings.set('firstPerson', true);
  settings.set('firstPerson', 'false');
  const restored = new Settings(storage);
  assert.equal(restored.get('firstPerson'), true);
});

test('the first-person camera mirrors the court at changes of ends and can look back at the glass', () => {
  const camera = new FirstPersonCamera();
  const near = { x: 2, y: -7, z: 1.1 };
  const target = { x: 4, y: 1, z: 2 };
  const view = { width: 960, height: 720, dt: 1 };
  camera.update(near, -1, target, view);
  const normal = camera.project(target);
  assert.ok(normal.depth > 0 && normal.x > 480);
  assert.ok(camera.pan(target) > 0);

  const mirror = p => ({ x: -p.x, y: -p.y, z: p.z });
  camera.update(mirror(near), 1, mirror(target), view);
  const reversed = camera.project(mirror(target));
  assert.ok(Math.abs(reversed.x - normal.x) < 1e-8);
  assert.ok(Math.abs(reversed.y - normal.y) < 1e-8);

  const behind = { x: -2, y: 9, z: 1.58 };
  assert.ok(camera.project(behind).depth < 0);
  camera.look(Math.PI / .006);
  camera.update(mirror(near), 1, mirror(target), view);
  assert.ok(camera.project(behind).depth > 0);
  assert.ok(camera.project(mirror(target)).depth < 0);
  camera.reset();
  camera.update(mirror(near), 1, mirror(target), view);
  assert.ok(camera.project(behind).depth < 0);
});

test('the raised viewpoint puts the net below eye level and keeps the held serve visible', () => {
  const camera = new FirstPersonCamera();
  const player = { x: 2.65, y: -8.4 }, ball = { x: 2.35, y: -8.05, z: .85 };
  for (const [width, height] of [[900, 780], [382, 705], [592, 382]]) {
    camera.update(player, -1, ball, { serving: true, width, height, dt: 1 });
    const eyeLine = camera.project({ x: 0, y: 0, z: camera.eye[2] });
    const net = camera.project({ x: 0, y: 0, z: .88 });
    assert.ok(net.y - eyeLine.y > height * .03);
    for (const projected of [camera.project(ball), net]) {
      assert.ok(projected.x > 0 && projected.x < width && projected.y > 0 && projected.y < height);
    }
  }
});

test('walking and joystick movement follow the 3D view while shot aim stays aligned with the net', () => {
  for (const end of [-1, 1]) {
    globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
    const view = new CourtView(); view.update(end);
    const input = new InputManager(() => {}, () => {}, () => true, view); input.enabled = true;
    const camera = new FirstPersonCamera();
    const player = { x: 0, y: end * 7 }, ball = { x: 0, y: 0, z: 1 };
    const renderHeading = () => camera.update(player, end, ball, { width: 900, height: 780, dt: 1 });
    const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type), { code }));
    const check = (actual, x, y) => {
      assert.ok(Math.abs(actual.x - x) < 1e-8, JSON.stringify(actual));
      assert.ok(Math.abs(actual.y - y) < 1e-8, JSON.stringify(actual));
    };
    const poll = () => input.poll(.1, end, false, camera);
    try {
      renderHeading();
      key('keydown', 'KeyW');
      check(poll().move, 0, -end);
      camera.look(Math.PI / 2 / .006); renderHeading();
      check(poll().move, -end, 0);
      key('keydown', 'KeyD'); key('keydown', 'Space');
      check(poll().move, 0, 0);
      assert.equal(input.preview(end).type, 'attack');
      check(input.preview(end).aim, -end / Math.SQRT2, -end / Math.SQRT2);
      camera.look(Math.PI / 2 / .006); renderHeading();
      key('keyup', 'Space'); key('keyup', 'KeyW'); key('keyup', 'KeyD');
      const { shot } = poll();
      assert.equal(shot.type, 'attack');
      check(shot.aim, -end / Math.SQRT2, -end / Math.SQRT2);
      key('keydown', 'KeyS'); key('keydown', 'Space');
      assert.equal(input.preview(end).type, 'defense');
      input.reset();

      const touch = () => Object.assign(new EventTarget(), { setPointerCapture() {}, style: { setProperty() {} } });
      const stick = Object.assign(touch(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) });
      const hit = touch(); input.bindTouch(stick, { hit });
      stick.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: 50, clientY: 10, pointerId: 1 }));
      check(poll().move, 0, end);
      hit.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 2 }));
      check(poll().move, 0, 0);
      assert.equal(input.preview(end).type, 'attack');
      hit.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 2 }));
      check(poll().shot.aim, 0, -end);
      check(poll().move, 0, end);
      check(input.poll(.1, end).move, 0, -end);
    } finally { input.dispose(); }
  }
});

test('the camera leads a fast reachable ball while keeping the current ball in frame', () => {
  const player = { x: 2, y: -7.2 };
  const ball = { x: 2.2, y: -6.2, z: FirstPersonCamera.EYE_HEIGHT };
  const view = { incoming: { contact: { x: 2.2, y: -8.3, z: 1.1 } }, width: 999, height: 780, dt: 1 / 60 };
  const slow = new FirstPersonCamera(), fast = new FirstPersonCamera();
  for (let frame = 0; frame < 12; frame++) {
    slow.update(player, -1, { ...ball, velocity: { y: -2 } }, view);
    fast.update(player, -1, { ...ball, velocity: { y: -9 } }, view);
  }
  assert.ok(fast.forward[0] > slow.forward[0] + .08);
  assertInFrame(fast, ball, view);
});

test('the camera glances toward a nearby partner beside or ahead and gives a passing ball priority', () => {
  const camera = new FirstPersonCamera(), player = { x: 2, y: -6 }, ball = { x: 2.5, y: -7.3, z: 1.1 };
  const view = { width: 999, height: 780, dt: 1 };
  for (const y of [-6, -3]) {
    camera.update(player, -1, ball, { ...view, partner: { x: -1, y } });
    assert.ok(camera.forward[0] < -.2 && camera.forward[1] > .85);
  }
  camera.update(player, -1, ball, { ...view, partner: { x: -1, y: -7 } });
  assert.ok(Math.abs(camera.forward[0]) < .02);
  camera.update(player, -1, ball, { ...view, partner: { x: -1, y: -3 }, incoming: { contact: ball } });
  assert.ok(camera.forward[0] > 0 && camera.forward[1] < 0);
});

function assertInFrame(camera, ball, { width, height }) {
  const { x, y, depth } = camera.project(ball);
  assert.ok(depth > FirstPersonCamera.NEAR && x > 0 && x < width && y > 0 && y < height,
    JSON.stringify({ ball, x, y, depth, width, height }));
}

test('a centered ball stays in the dead zone and a low bounce frames its expected return', () => {
  const camera = new FirstPersonCamera(), player = { x: 2, y: -7 };
  const second = new FirstPersonCamera();
  const view = { incoming: { assigned: true, contact: { x: 2, y: -6, z: .9, time: .25 } },
    width: 999, height: 780, dt: 1 / 60 };
  const ball = { x: 2.6, y: -3.2, z: 1.35 };
  camera.update(player, -1, ball, view);
  const forward = [...camera.forward];
  for (let i = 0; i < 30; i++) camera.update(player, -1, ball, view);
  assert.deepEqual(camera.forward, forward);
  for (let i = 0; i < 45; i++) {
    camera.update(player, -1, { x: 2, y: -7, z: .05 }, view);
    second.update(player, -1, { x: 2, y: -7, z: .55 }, view);
  }
  assert.deepEqual(camera.forward, second.forward);
  assert.ok(Math.asin(camera.forward[2]) >= FirstPersonCamera.MIN_PITCH);
});

test('automatic rear turns and high-lob tilt obey speed and pitch limits', () => {
  const camera = new FirstPersonCamera(), player = { x: 2, y: -7 };
  const view = { incoming: { assigned: true }, width: 999, height: 780, dt: 1 / 120 };
  const yaw = () => Math.atan2(camera.forward[0], camera.forward[1]);
  const pitch = () => Math.asin(camera.forward[2]);
  const behind = { x: 1.99, y: -9.4, z: 6 };
  let maxPitch = pitch(), maxYawTravel = 0, priorYawRate = 0;
  for (let i = 0; i < 150; i++) {
    const oldYaw = yaw(), oldPitch = pitch();
    camera.update(player, -1, { ...behind, x: i % 2 ? 2.01 : 1.99 }, view);
    if (!i) continue; // Ignore the initial basis before the first update.
    const delta = yaw() - oldYaw, yawRate = Math.atan2(Math.sin(delta), Math.cos(delta)) / view.dt;
    assert.ok(Math.abs(yawRate) <= FirstPersonCamera.AUTO_TURN_SPEED + 1e-8);
    if (i > 1) assert.ok(Math.abs(yawRate - priorYawRate) <= FirstPersonCamera.TURN_ACCELERATION * view.dt + 1e-8);
    priorYawRate = yawRate;
    assert.ok(Math.abs(pitch() - oldPitch) <= FirstPersonCamera.TILT_SPEED * view.dt + 1e-8);
    assert.ok(pitch() <= FirstPersonCamera.MAX_PITCH + 1e-8);
    maxPitch = Math.max(maxPitch, pitch());
    maxYawTravel += Math.abs(yawRate) * view.dt;
  }
  assert.ok(maxYawTravel > 1.7 && maxPitch > .15);
});

test('a return takes over from manual look and holds through forecast gaps until a sustained handoff', () => {
  const camera = new FirstPersonCamera();
  const player = { x: 1, y: -6.5 };
  const ball = { x: 1.45, y: -8, z: 1.4, shotId: 7 };
  const view = { width: 999, height: 780, dt: 1 / 60 };
  const update = (incoming, frames) => {
    for (let frame = 0; frame < frames; frame++)
      camera.update(player, -1, ball, { ...view, incoming });
  };
  update(null, 1);
  camera.look(-Math.PI / .012);
  update(null, 1);
  assert.ok(camera.forward[0] < -.95, 'Manual look works before the incoming ball is assigned');
  update({ assigned: true }, 1);
  assert.ok(camera.locked);
  assert.notEqual(camera.rearSide(ball), 0);
  update({ contact: null }, 100);
  assert.ok(camera.locked, 'Loss of the forecast during the same shot retains the lock');
  assertInFrame(camera, ball, view);
  camera.look(Math.PI / .006);
  camera.recenter();
  update({ partnerAssigned: true }, 6);
  assert.ok(camera.locked, 'A brief change of assignment keeps the ball in frame');
  assertInFrame(camera, ball, view);
  update({ partnerAssigned: true }, 135);
  assert.equal(camera.locked, false);
  assert.ok(camera.forward[1] > .98, 'The view returns toward the net after the handoff');
  update({ assigned: true }, 1);
  camera.update(player, -1, { ...ball, shotId: 8 }, { ...view, incoming: { contact: null } });
  assert.equal(camera.locked, false, 'A different shot needs its own assignment');
});

test('camera assignment uses a reachable contact even when a fallback wins the chase plan', () => {
  const player = { id: 0, x: 2, y: -7, lane: 1, controller: { kind: 'human' } };
  const partner = { id: 1, x: 1, y: -6, lane: -1, controller: { kind: 'ai' } };
  const fallback = { x: -.4, y: -6, z: .15, time: .25, backGlassContacts: 1 };
  const contact = { x: 2, y: -8, z: .9, time: .4, backGlassContacts: 1 };
  const ball = { velocity: { x: 0, y: 1 } };
  const planner = new InterceptionPlanner();
  const plan = planner.choose([player, partner], [fallback, contact], ball, -1);
  assert.equal(plan.chaser, partner.id);
  assert.equal(plan.bestReachable.chaser, player.id);
  assert.equal(plan.bestReachable.intercept, contact);
  assert.equal(planner.choose([player], [fallback], ball, -1).bestReachable, null);
});

test('the overhead game can run with a saved first-person setting when no 3D surface was supplied', () => {
  const settings = new Settings(null);
  settings.set('firstPerson', true);
  const { game, advance } = harness({ settings });
  try {
    game.start();
    assert.equal(game.firstPerson, false);
    assert.equal(game.firstPersonAvailable, false);
    advance(.2);
    assert.equal(game.phase, 'serve');
  } finally { game.dispose(); }
});
