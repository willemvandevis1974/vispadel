import test from 'node:test';
import assert from 'node:assert/strict';
import AIShotPressure from '../js/AIShotPressure.js';
import AIRecoveryPlanner from '../js/AIRecoveryPlanner.js';
import AIController from '../js/AIController.js';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import Ball from '../js/Ball.js';

function contact({ end = 1, pace = 18, age = .28, speed = 4.4, distance = .72, difficulty = 'easy', away = false } = {}) {
  const pressure = new AIShotPressure(), ball = new Ball();
  const player = { id: 2, team: 1, x: 0, y: end * 4, speed,
    velocity: { x: 0, y: away ? -end * speed : end * speed }, controller: { kind: 'ai' } };
  ball.place(distance, end * 4, 1.3); ball.launch({ x: 0, y: end * pace, z: 0 });
  pressure.observe(player, ball, AIController.SETUP_TIME[difficulty]);
  ball.advance(ball.position, ball.velocity, age);
  player.controller.contactPressure = () => pressure.evaluate(player, ball, difficulty);
  return { player, ball, pressure, value: () => pressure.evaluate(player, ball, difficulty) };
}

test('fast rushed contacts force weaker defensive returns while a prepared racket can handle pace', () => {
  for (const end of [-1, 1]) {
    const prepared = contact({ end, age: .9, speed: 0 });
    const rushed = contact({ end });
    const gentle = contact({ end, pace: 5, age: .9, speed: 0 });
    assert.ok(rushed.value() > prepared.value() + .5);
    assert.ok(prepared.value() < .3 && gentle.value() === 0);
    // This checks the successful weak-reply branch. Physical net/out failures
    // across seeds and levels are measured separately in return-errors.test.js.
    const choose = fixture => Array.from({ length: 20 }, (_, seed) => new ShotSelector(seed + 1).choose(fixture.player, fixture.ball,
      { lastTeam: 0, bounces: 0, wallRebound: false }, { type: 'attack', charge: .65, aim: { x: 0, y: -end * .3 } }, end)).find(shot => !shot.contactError);
    const normal = choose(gentle), defended = choose(rushed);
    assert.equal(normal.family, 'attack');
    assert.equal(defended.family, 'defense');
    assert.ok(['Block', 'Lob'].includes(defended.name));
    assert.ok(defended.quality < normal.quality - .4);
    assert.ok(Math.abs(defended.target.y) < Math.abs(normal.target.y) - 1);
    // The weak reply is a real ball with time for the attacker to reach an
    // overhead, rather than only a lower number in the shot statistics.
    let overhead = false, crossed = false;
    for (let t = .02; t < 3; t += .02) {
      const point = PhysicsWorld.trajectory(rushed.ball.position, defended.velocity, t, defended.spin).position;
      if (point.z < Court.BALL_RADIUS) break;
      crossed ||= point.y * end < 0 && point.z > 1;
      overhead ||= point.y * end < -1 && Math.abs(point.y) < 6 && point.z > 2 && point.z < 3.15;
    }
    assert.ok(crossed && overhead, JSON.stringify(defended));
  }
});

test('stretching, running and being caught moving away worsen an otherwise identical return', () => {
  const balanced = contact({ pace: 13, age: .5, speed: 0 });
  const stretching = contact({ pace: 13, age: .5, speed: 0, distance: 1.18 });
  const moving = contact({ pace: 13, age: .5, speed: 4.4 });
  assert.ok(stretching.value() > balanced.value() + .2);
  assert.ok(moving.value() > balanced.value() + .2);
  // Give the incoming contact a depth offset so the initial direction of
  // travel can either help or hinder recovery toward the same racket point.
  const toward = contact({ pace: 13, age: .5, speed: 4.4 });
  toward.ball.advance({ x: .72, y: 5, z: 1.3 }, toward.ball.velocity, 0);
  toward.player.y = 5;
  const away = contact({ pace: 13, age: .5, speed: 4.4, away: true });
  away.ball.advance({ x: .72, y: 5, z: 1.3 }, away.ball.velocity, 0);
  away.player.y = 5;
  assert.ok(away.value() > toward.value());
});

test('higher difficulties handle more pressure but still produce defensive replies when stretched and rushed', () => {
  const values = ['easy', 'medium', 'hard'].map(difficulty => contact({ difficulty, distance: 1.18 }).value());
  assert.ok(values[0] >= values[1] && values[1] > values[2]);
  assert.ok(values[2] > AIShotPressure.BLOCK_PRESSURE);
});

test('rushed high-speed reaches attempt a swing but mishit more often than comfortable slow contacts', () => {
  const misses = { slow: 0, fast: 0 };
  for (let seed = 1; seed <= 240; seed++) for (const pace of ['slow', 'fast']) {
    const ai = new AIController(seed * 7919), ball = new Ball();
    const player = { id: 2, team: 1, lane: 1, x: -1.12, y: 4, speed: 0, velocity: { x: 0, y: 0 } };
    ball.place(0, 4, 1.3); ball.launch({ x: 0, y: pace === 'fast' ? 22 : 4, z: 0 });
    ball.advance(ball.position, ball.velocity, .35);
    const context = { player, ball, end: 1, phase: 'rally', difficulty: 'easy', chaser: 2,
      rules: { lastTeam: 0, service: false }, intercept: ball.position };
    const command = ai.sample(context, 1 / 120);
    assert.ok(command.shot, 'A reachable ball must receive an attempted return.');
    player.controller = ai;
    const shot = new ShotSelector().choose(player, ball, context.rules, { ...command.shot, aim: command.aim }, 1);
    if (shot.contactError) misses[pace]++;
    const replay = new ShotSelector().choose(player, ball, context.rules, { ...command.shot, aim: command.aim }, 1);
    assert.deepEqual(replay, shot, 'Re-evaluating the same stroke cannot reroll its contact error.');
  }
  assert.ok(misses.fast > misses.slow + 35, JSON.stringify(misses));
  assert.ok(misses.slow < 40 && misses.fast < 160, JSON.stringify(misses));
});

test('routine contacts are attempted even while advancing and when the seeded error roll would miss', () => {
  for (const end of [-1, 1]) for (const pace of [4, 6, 7]) for (const difficulty of ['easy', 'medium', 'hard']) for (let seed = 1; seed <= 60; seed++) {
    const ai = new AIController(seed * 7919), ball = new Ball();
    const player = { id: 2, team: 1, lane: -end, x: 2.72, y: end * 5,
      speed: 4.4, velocity: { x: 0, y: -end * 4.4 } };
    ball.place(2, end * 5, 1.3); ball.launch({ x: 0, y: end * pace, z: 2 });
    ball.advance(ball.position, ball.velocity, .6);
    const rules = { lastTeam: 0, service: false };
    const command = ai.sample({ player, ball, end, phase: 'rally', difficulty, chaser: 2,
      rules, intercept: ball.position }, 1 / 120);
    assert.ok(ai.contactPressure(player, ball, rules, difficulty) < AIShotPressure.BLOCK_PRESSURE);
    assert.ok(command.shot, JSON.stringify({ end, pace, difficulty, seed }));
  }
});

test('advancing stretched forehands and backhands attempt ordinary blocks instead of random missed swings', () => {
  let blocks = 0, emergencyPressure = 0;
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const pace of [9, 10, 12]) {
    for (const age of [.35, .6]) for (const difficulty of ['easy', 'medium', 'hard']) for (let seed = 1; seed <= 60; seed++) {
      const ai = new AIController(seed * 7919), ball = new Ball();
      const player = { id: 2, team: 1, lane: -end, x: 2.35, y: end * 5,
        speed: 4.4, velocity: { x: 0, y: -end * 4.4 } };
      ball.place(player.x + side * 1.12, player.y, 1.3);
      ball.launch({ x: 0, y: end * pace, z: 0 });
      ball.advance(ball.position, ball.velocity, age);
      const rules = { lastTeam: 0, service: false };
      const command = ai.sample({ player, ball, end, phase: 'rally', difficulty, chaser: 2,
        rules, intercept: ball.position }, 1 / 120);
      const pressure = ai.contactPressure(player, ball, rules, difficulty);
      if (pressure > AIShotPressure.LOB_PRESSURE) emergencyPressure++;
      assert.ok(command.shot, JSON.stringify({ end, side, pace, difficulty, seed, age, pressure }));
      if (pressure > AIShotPressure.BLOCK_PRESSURE) {
        blocks++;
        assert.equal(command.shot.type, 'defense');
      }
    }
  }
  assert.ok(blocks > 100 && emergencyPressure > 100, 'Exercise running reaches that look desperate despite ordinary pace.');
});

test('pressure is reassessed at actual contact, stays deterministic, and surface contacts do not restart preparation', () => {
  const fixture = contact({ speed: 0 }), { player, ball, pressure } = fixture;
  const before = fixture.value();
  assert.equal(fixture.value(), before);
  pressure.observe(player, ball, AIController.SETUP_TIME.easy); assert.equal(fixture.value(), before);
  ball.collide(ball.position, { x: 0, y: 4, z: 0 });
  pressure.observe(player, ball, AIController.SETUP_TIME.easy);
  assert.ok(fixture.value() < before - .3, 'A slowing rebound can relieve pressure.');
  ball.advance(ball.position, ball.velocity, .8);
  assert.equal(fixture.value(), 0, 'Extra preparation time makes the same contact comfortable.');
  ball.launch({ x: 0, y: 18, z: 0 }); pressure.observe(player, ball, .25);
  assert.ok(fixture.value() > .7, 'A new stroke starts a fresh preparation window.');
  pressure.reset(); assert.equal(fixture.value(), 0);
});

test('outgoing short high balls make both teammates retreat, while low short balls and deep lobs permit advancing', () => {
  for (const end of [-1, 1]) {
    const opponents = [{ x: 1, y: -end * 3 }, { x: -2.35, y: -end * 6.5 }];
    for (const type of ['short lob', 'deep lob', 'low short', 'deep drive']) {
      const ball = new Ball(), start = { x: 1, y: end * 6, z: .8 };
      const deep = type.startsWith('deep');
      ball.place(start.x, start.y, start.z);
      ball.launch(PhysicsWorld.solve(start, { x: 1, y: -end * (deep ? 9 : 4), z: Court.BALL_RADIUS },
        type.includes('lob') ? 2.45 : type === 'low short' ? 1.1 : 1.2));
      const path = new PhysicsWorld(new Court()).predict(ball, -end, 3.5, 0);
      const planner = new AIRecoveryPlanner(), plan = planner.choose(path, opponents, ball, end);
      assert.ok(type === 'short lob' ? plan.depth > 6.5 : plan.depth < 4, JSON.stringify({ end, type, plan }));
      for (const lane of [-1, 1]) {
        const ai = new AIController(71), player = { id: lane + 2, team: 1, lane,
          x: Court.laneCenter(lane, end), y: end * 5, velocity: { x: 0, y: 0 } };
        const command = ai.sample({ player, ball, end, phase: 'rally', rules: { lastTeam: 1 }, recoveryDepth: plan.depth }, 1 / 120);
        assert.ok(type === 'short lob' ? command.move.y * end > 0 : command.move.y * end < 0);
      }
      assert.deepEqual(planner.choose([], [], ball, end), plan, 'Recovery stays fixed through the flight.');
    }
  }
});

test('unreachable overheads do not cause retreat and a new outgoing stroke updates the recovery', () => {
  const ball = new Ball(); ball.place(0, 6, .8); ball.launch({ x: 0, y: -10, z: 4 });
  const planner = new AIRecoveryPlanner();
  const path = [{ x: 1, y: -3, z: 2.5, time: .4, bounces: 0, backGlassContacts: 0, fenceContacts: 0 }];
  assert.ok(planner.choose(path, [{ x: -4, y: -9 }], ball, 1).depth < 4);
  ball.launch(ball.velocity);
  assert.ok(planner.choose(path, [{ x: 1, y: -3 }], ball, 1).depth > 6.5);
  // A receiver cannot volley a serve even when its trajectory is high.
  ball.launch(ball.velocity);
  assert.ok(planner.choose(path, [{ x: 1, y: -3 }], ball, 1, true).depth < 4);
});
