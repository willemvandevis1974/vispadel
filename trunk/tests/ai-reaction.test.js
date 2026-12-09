import test from 'node:test';
import assert from 'node:assert/strict';
import AIController from '../js/AIController.js';
import Ball from '../js/Ball.js';
import AIBallRead from '../js/AIBallRead.js';
import InterceptionPlanner from '../js/InterceptionPlanner.js';

test('AI moves on a useful read immediately and takes reachable contacts during a new read', () => {
  for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
    const ai = new AIController(71), ball = new Ball();
    const player = { id: 2, team: 1, lane: -1, x: 2.35, y: 3.6, speed: 0, velocity: { x: 0, y: 0 } };
    const rules = { lastTeam: 0, service: false };
    const context = { player, ball, rules, difficulty, phase: 'rally', end: 1 };
    ball.place(0, -2, 1);
    ball.launch({ x: 4, y: 8, z: 2 });
    assert.ok(ai.sample({ ...context, shadeX: 4 }, .005).move.x > 0);
    assert.ok(ai.sample({ ...context, shadeX: 1 }, .005).move.x < 0);

    ball.place(player.x - .72, player.y, 1);
    ball.launch({ x: 0, y: 6, z: 1 });
    ball.recordRebound('fence', 'x', true);
    assert.ok(ai.returnShot(context), 'A close, legal ball can be played before a full read.');
    assert.equal(ai.returnShot(context), null, 'The same player strikes the incoming ball only once.');
    ball.launch({ x: 0, y: 6, z: 1 });
    assert.ok(ai.returnShot(context), 'The previous swing does not impose a delay on a new return.');
  }
});

test('a prepared AI can hit a stronger overhead while an arriving ball still gets an immediate swing', () => {
  const returns = prepared => {
    const ai = new AIController(71), ball = new Ball();
    const player = { id: 2, team: 1, lane: -1, x: 2, y: 4, speed: 0, velocity: { x: 0, y: 0 } };
    const context = { player, ball, rules: { lastTeam: 0, service: false }, difficulty: 'hard',
      phase: 'rally', end: 1, chaser: 2, intercept: { x: 2.72, y: 3.84, z: 2.5 }, contactManaged: true };
    ball.place(2.72, 1, 2.5);
    ball.launch({ x: 0, y: 1, z: 0 });
    if (prepared) {
      for (let frame = 0; frame < 60; frame++) {
        ai.sample(context, 1 / 120);
        ball.advance(ball.position, ball.velocity, 1 / 120);
      }
    }
    ball.advance({ x: 2.72, y: 4, z: 2.5 }, ball.velocity, .01);
    return ai.returnShot(context);
  };
  assert.ok(returns(true).charge > .65);
  assert.equal(returns(false).charge, .13);
});

test('the early ball forecast comes from observed positions and is available sooner on Extreme', () => {
  const ball = new Ball(), easy = new AIBallRead(), extreme = new AIBallRead();
  ball.place(0, 1, 2);
  ball.launch({ x: -9, y: -9, z: 8 }, 10);
  const physics = { predict: model => [model] };
  for (let frame = 0; frame <= 8; frame++) {
    easy.observe(ball, 'easy');
    extreme.observe(ball, 'extreme');
    if (frame === 3) {
      assert.deepEqual(easy.forecast(ball, 1, 0, physics).path, []);
      assert.ok(extreme.forecast(ball, 1, 0, physics).velocity.y > 0);
    }
    if (frame < 8) ball.advance({ x: frame * .02, y: 1 + (frame + 1) * .1, z: 2 }, ball.velocity, .02);
  }
  const read = easy.forecast(ball, 1, 0, physics);
  assert.ok(read.velocity.x > 0 && read.velocity.y > 0, 'Use observed displacement despite the different internal velocity.');
  assert.equal(read.path[0].spin.top, 0);
  easy.bounce('glass');
  easy.observe(ball, 'easy');
  assert.deepEqual(easy.forecast(ball, 1, 0, physics).path, []);
});

test('a contact reachable while moving toward it can be out of reach when the defender must reverse', () => {
  const player = { id: 2, x: 2, y: 6.5, lane: -1, controller: { kind: 'ai' } };
  const ball = new Ball();
  const point = { x: 2.72, y: 7.65, z: 1, time: .30 };
  const read = { path: [point], difficulty: 'easy' };
  const planner = new InterceptionPlanner();
  const choose = y => planner.choose([{ ...player, velocity: { x: 0, y } }], [], ball, 1, () => read);
  assert.equal(choose(3.8).bestReachable?.intercept, point);
  assert.equal(choose(-3.8).bestReachable, null);
});
