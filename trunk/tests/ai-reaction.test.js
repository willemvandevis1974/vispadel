import test from 'node:test';
import assert from 'node:assert/strict';
import AIController from '../js/AIController.js';
import Ball from '../js/Ball.js';

function reaction(seed, difficulty) {
  const ai = new AIController(seed), ball = new Ball();
  const player = { id: 2, team: 1, lane: -1, x: 2.35, y: 3.6, velocity: { x: 0, y: 0 } };
  ball.place(0, -2, 1); ball.launch({ x: 4, y: 8, z: 2 });
  const context = { player, ball, difficulty, phase: 'rally', end: 1, chaser: 2,
    intercept: { x: 4.2, y: 2.5, z: 1 }, rules: { lastTeam: 0, service: false } };
  let first = null;
  for (let i = 0; i < 90; i++) {
    const command = ai.sample(context, .005);
    if (Math.hypot(command.move.x, command.move.y) > 0) { first = ball.age; break; }
    assert.equal(command.shot, null);
    ball.advance(ball.position, ball.velocity, .005);
  }
  assert.notEqual(first, null);
  return first;
}

test('AI waits before moving to a newly predicted shot, with bounded variation and distinct difficulties', () => {
  const delays = {};
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const base = AIController.REACTION[difficulty];
    delays[difficulty] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const delay = reaction(seed, difficulty);
      assert.ok(delay >= base * .8 && delay <= base * 1.2 + .005, JSON.stringify({ difficulty, delay }));
      assert.equal(delay, reaction(seed, difficulty), 'Seeded checks remain reproducible.');
      delays[difficulty].push(delay);
    }
    assert.ok(new Set(delays[difficulty]).size > 4, 'Reaction times must vary between shots/players.');
  }
  assert.ok(Math.min(...delays.easy) > Math.max(...delays.medium));
  assert.ok(Math.min(...delays.medium) > Math.max(...delays.hard));
});

test('bounces do not restart reaction and each new racket contact starts a fresh response', () => {
  const ai = new AIController(71), ball = new Ball();
  const player = { id: 2, team: 1, lane: -1, x: 2.35, y: 3.6, velocity: { x: 0, y: 0 } };
  ball.place(0, -2, 1); ball.launch({ x: 4, y: 8, z: 2 });
  const context = { player, ball, difficulty: 'easy', phase: 'rally', end: 1, chaser: 2,
    intercept: { x: 4.2, y: 2.5, z: 1 }, rules: { lastTeam: 0, service: false } };
  assert.deepEqual(ai.sample(context, .01).move, { x: 0, y: 0 });
  ball.advance(ball.position, ball.velocity, .4);
  const ready = ai.sample(context, .01); assert.ok(Math.hypot(ready.move.x, ready.move.y) > 0);
  ball.collide(ball.position, ball.velocity, true);
  assert.deepEqual(ai.sample(context, .01).aim, ready.aim);
  const current = ai.sample(context, .01).move;
  ball.launch({ x: -4, y: 8, z: 2 }); context.intercept.x = -4;
  const next = ai.sample(context, .01);
  assert.deepEqual(next.move, current, 'Continue previous recovery instead of instantly following the new target.');
  ball.advance(ball.position, ball.velocity, .4);
  assert.ok(ai.sample(context, .01).move.x < 0);
});
