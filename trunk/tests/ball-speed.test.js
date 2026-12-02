import test from 'node:test';
import assert from 'node:assert/strict';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Settings from '../js/Settings.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
function flight(speed) {
  const ball = new Ball(), events = [];
  ball.speed = speed;
  ball.place(0, -6, 1.6); ball.launch({ x: 1, y: -8, z: 1 }, { top: 3, side: 0 });
  const rules = { result: null, floor() { events.push('floor'); }, wall() { events.push('wall'); }, net() { events.push('net'); } };
  const physics = new PhysicsWorld(new Court());
  return { ball, events, physics, step: dt => physics.step(ball, rules, dt) };
}

test('ball speed persists, restores the original pace, and rejects invalid stored and runtime values', () => {
  let saved = '{}';
  const storage = { getItem: () => saved, setItem: (key, value) => { saved = value; } };
  const settings = new Settings(storage); assert.equal(settings.get('ballSpeed'), 1);
  for (const speed of [.75, 1.25, 1.5, 2, 1]) {
    settings.set('ballSpeed', speed); assert.equal(new Settings(storage).get('ballSpeed'), speed);
  }
  for (const speed of [.74, 2.01, NaN, Infinity, '1.5', null]) {
    settings.set('ballSpeed', speed); assert.equal(settings.get('ballSpeed'), 1);
    saved = JSON.stringify({ ballSpeed: speed }); assert.equal(new Settings(storage).get('ballSpeed'), 1);
  }
});

test('faster and slower balls follow the same floor and glass path in proportionally less or more real time', () => {
  const normal = flight(1);
  for (let i = 0; i < 150; i++) normal.step(1 / 120);
  assert.ok(normal.events.includes('floor') && normal.events.includes('wall'));
  for (const speed of [.75, 1.25, 1.5, 2]) {
    const changed = flight(speed);
    for (let i = 0; i < 150; i++) changed.step(1 / (120 * speed));
    for (const axis of ['x', 'y', 'z']) {
      near(changed.ball.position[axis], normal.ball.position[axis]);
      near(changed.ball.velocity[axis], normal.ball.velocity[axis]);
      near(changed.ball.actualVelocity[axis], changed.ball.velocity[axis] * speed);
    }
    near(changed.ball.age, 1.25 / speed);
    near(changed.ball.spin.top, normal.ball.spin.top);
    assert.deepEqual(changed.events, normal.events);
  }
});

test('2x speed uses small collision substeps at the normal game tick rate', () => {
  const normal = flight(1), fast = flight(2);
  for (let i = 0; i < 75; i++) { normal.step(1 / 120); normal.step(1 / 120); fast.step(1 / 120); }
  assert.deepEqual(fast.ball.position, normal.ball.position);
  assert.deepEqual(fast.ball.velocity, normal.ball.velocity);
  assert.deepEqual(fast.events, normal.events);
  near(fast.ball.age, normal.ball.age / 2);
});

test('prediction reports shorter arrival and back-glass times with the same positions and rebound history', () => {
  const normal = flight(1), fast = flight(2);
  for (const { ball } of [normal, fast]) { ball.place(0, -6, .7); ball.launch({ x: 0, y: -8, z: -1 }); }
  const path = normal.physics.predict(normal.ball, -1, 2, 0);
  const faster = fast.physics.predict(fast.ball, -1, 1, 0);
  assert.ok(path.some(point => point.backGlassContacts > 0));
  assert.equal(faster.length, path.length);
  path.forEach((point, i) => assert.deepEqual(faster[i], { ...point, time: point.time / 2, backGlassTime: point.backGlassTime / 2 }));
});
