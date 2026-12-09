import test from 'node:test';
import assert from 'node:assert/strict';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import ShotSelector from '../js/ShotSelector.js';

function smash({ end = -1, x = .72, side = 0, aimX = side * Math.SQRT1_2, depth = .8, height = 2.8,
  charge = .95, distance = .72, speed = 0, type = 'attack', wall = false, assistance = 'balanced', difficulty = 'medium' } = {}) {
  const court = new Court(), score = new Scoreboard(), ball = new Ball();
  if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
  const rules = new RallyRules(court, score), events = [];
  const player = { id: 0, team: 0, x: x - distance, y: end * depth, speed };
  ball.place(x, player.y, height);
  rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
  rules.hit(player, ball);
  if (wall) { rules.floor(0, -end * 5); rules.wall(0, -end * 10, 'glass'); }
  const aim = { x: aimX, y: -end * Math.sqrt(1 - aimX ** 2) };
  const shot = new ShotSelector(23).choose(player, ball, rules, { type, charge, aim }, end, assistance, { difficulty });
  // The selection itself must not change scoring or bypass the ordinary hit rules.
  rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
  rules.hit(player, ball, shot.name);
  ball.launch(shot.velocity, shot.spin);
  const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
  const advance = () => { for (let i = 0; i < 600 && !rules.result; i++) physics.step(ball, rules, 1 / 120); };
  return { shot, ball, rules, events, physics, advance };
}

test('exceptional net smashes bounce legally then clear the intended wall at both ends and across the court', () => {
  for (const end of [-1, 1]) for (const x of [-3.5, .72, 3.5]) for (const side of [-1, 0, 1]) {
    const flight = smash({ end, x, side });
    assert.equal(flight.shot.name, 'Smash'); assert.equal(flight.rules.result, null);
    assert.ok(flight.shot.velocity.z < 0, 'The smash must travel down to the floor first.');
    flight.advance();
    const { ball, rules, events } = flight, diagnostic = JSON.stringify({ end, x, side, events, result: rules.result });
    assert.deepEqual(events.map(event => event.type), ['bounce'], diagnostic);
    assert.ok(events[0].y * end < 0, diagnostic);
    assert.equal(rules.result?.winner, 0, diagnostic); assert.equal(ball.active, false);
    if (side) {
      assert.match(rules.result.reason, /^Por tres/);
      assert.ok(ball.x * side >= Court.HALF_WIDTH - Court.BALL_RADIUS && ball.z > 3, diagnostic);
      assert.ok(Math.abs(ball.y) < 6, 'The exit must clear the 3 m side section.');
    } else {
      assert.match(rules.result.reason, /^Por cuatro/);
      assert.ok(ball.y * -end >= Court.HALF_LENGTH - Court.BALL_RADIUS && ball.z > 4, diagnostic);
    }
  }
});

test('smash finish still requires net position, high contact, power and good contact quality', () => {
  for (const end of [-1, 1]) for (const context of [
    { depth: 3.5 }, { height: 2.1 }, { charge: .6 }, { distance: 1.3 }, { speed: 10 },
    { type: 'neutral' }, { type: 'defense' }, { wall: true }
  ]) {
    const flight = smash({ end, ...context }); flight.advance();
    assert.doesNotMatch(flight.rules.result?.reason ?? '', /^Por (tres|cuatro)/, JSON.stringify(context));
  }
});

test('slightly angled por cuatro smashes follow the aim and still clear the back wall', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const x of [side * -3.8, .72, side * 4.8]) {
      let previousOffset = 0;
      for (const amount of [.15, .45]) {
        const flight = smash({ end, x, aimX: side * amount });
        const { ball, shot, rules, events } = flight;
        const diagnostic = JSON.stringify({ end, x, side, amount, shot });
        assert.equal(shot.finish, 'Por cuatro', diagnostic);
        flight.advance();
        assert.deepEqual(events.map(event => event.type), ['bounce'], diagnostic);
        assert.match(rules.result?.reason ?? '', /^Por cuatro/, diagnostic);
        const offset = (rules.call.position.x - x) * side;
        assert.ok(offset > previousOffset && offset <= 1.5, diagnostic);
        assert.ok(Math.abs(ball.x) < Court.HALF_WIDTH - Court.BALL_RADIUS, diagnostic);
        previousOffset = offset;
      }
    }
  }
});

test('the wider finish window produces real exits from imperfect contacts farther from the net', () => {
  for (const end of [-1, 1]) for (const side of [-1, 0, 1]) {
    const flight = smash({ end, side, depth: 1.6, height: 2.6, charge: .8, distance: .95 });
    assert.ok(flight.shot.finish, JSON.stringify({ end, side, shot: flight.shot }));
    flight.advance();
    assert.deepEqual(flight.events.map(event => event.type), ['bounce']);
    assert.match(flight.rules.result?.reason ?? '', side ? /^Por tres/ : /^Por cuatro/);
  }
});

test('AI quality leaves finish distance unchanged while Easy broadens the controlled overhead window', () => {
  const ball = new Ball(); ball.place(.72, -3, 3);
  for (const kind of ['human', 'gamepad', 'remote', 'ai']) for (let i = 0; i < 30; i++) {
    ball.launch({ x: 0, y: 0, z: 0 });
    const player = { id: 0, controller: { kind } };
    const normal = ShotSelector.shotTuning(player, ball, 23, 'medium');
    const hard = ShotSelector.shotTuning(player, ball, 23, 'hard');
    const baseDistance = ShotSelector.shotTuning({ ...player, controller: { kind: 'ai' } }, ball, 23, 'hard').finish.netDistance;
    assert.ok(Math.abs(hard.finish.netDistance - baseDistance - (kind === 'ai' ? 0 : 1)) < 1e-12);
    assert.deepEqual(normal.finish, hard.finish);
    const easy = ShotSelector.shotTuning(player, ball, 23, 'easy');
    assert.equal(normal.finish.netDistance, easy.finish.netDistance);
    assert.equal(easy.finish.netDistance, hard.finish.netDistance);
    if (kind === 'ai') assert.deepEqual(easy, normal);
    else {
      assert.ok(Math.abs(normal.finish.contactHeight - easy.finish.contactHeight - .3) < 1e-12);
      assert.ok(easy.finish.maxContactHeight >= 3.9 && easy.finish.maxContactHeight <= 4.1);
      assert.ok(easy.finish.waitTime >= .18 && easy.finish.waitTime <= .26);
      assert.ok(easy.finish.lift >= .525 && easy.finish.lift <= .575);
      assert.ok(Math.abs(easy.finish.flightTime / normal.finish.flightTime - .7) < 1e-12);
      assert.equal(easy.finish.charge, normal.finish.charge); assert.equal(easy.finish.quality, normal.finish.quality);
      assert.deepEqual(easy.fence, normal.fence);
    }
  }
});

test('Easy lower and higher contacts produce both real finishes throughout the extra distance', () => {
  for (const end of [-1, 1]) for (const depth of [2.5, 3]) for (const height of [2.1, 3.7]) {
    for (const side of [-1, 0, 1]) for (const x of [-2, .72, 2]) {
      const flight = smash({ end, depth, height, side, x, charge: .9, distance: .95, difficulty: 'easy' });
      const diagnostic = JSON.stringify({ end, depth, height, side, x, shot: flight.shot });
      assert.equal(flight.shot.finish, side ? 'Por tres' : 'Por cuatro', diagnostic);
      flight.advance();
      assert.deepEqual(flight.events.map(event => event.type), ['bounce'], diagnostic);
      assert.match(flight.rules.result?.reason ?? '', side ? /^Por tres/ : /^Por cuatro/, diagnostic);
    }
  }
});

test('Easy buffers a premature overhead only when a viable contact is coming within the existing swing window', () => {
  const selector = new ShotSelector(), ball = new Ball(), player = { id: 0, team: 0, x: 0, y: -2.7, speed: 0, controller: { kind: 'human' } };
  const rules = { lastTeam: 1, bounces: 0, wallRebound: false };
  const pending = { type: 'attack', charge: .9, aim: { x: 0, y: 1 }, age: 0, life: .34 };
  ball.place(1.65, -2.7, 2.5); ball.launch({ x: -6, y: 0, z: 0 });
  assert.equal(ShotSelector.finishStatus(player, ball, rules, pending, -1, 23, 'easy').ready, false);
  assert.equal(selector.shouldWaitForFinish(player, ball, rules, pending, -1, 'easy'), true);
  for (const difficulty of ['medium', 'hard']) assert.equal(selector.shouldWaitForFinish(player, ball, rules, pending, -1, difficulty), false);
  assert.equal(selector.shouldWaitForFinish(player, ball, rules, { ...pending, life: .01 }, -1, 'easy'), false);
  assert.equal(selector.shouldWaitForFinish(player, ball, rules, { ...pending, age: .3 }, -1, 'easy'), false);
  assert.equal(selector.shouldWaitForFinish(player, ball, rules, { ...pending, type: 'neutral' }, -1, 'easy'), false);
  assert.equal(selector.shouldWaitForFinish(player, ball, { ...rules, wallRebound: true }, pending, -1, 'easy'), false);
  const next = PhysicsWorld.trajectory(ball.position, ball.velocity, .12, ball.spin);
  ball.advance(next.position, next.velocity, .12);
  assert.equal(ShotSelector.finishStatus(player, ball, rules, pending, -1, 23, 'easy').ready, true);
  assert.equal(selector.shouldWaitForFinish(player, ball, rules, { ...pending, age: .12, life: .22 }, -1, 'easy'), false);
});

test('all AI quality levels produce real por cuatro exits from the same expanded distance at both ends', () => {
  for (const end of [-1, 1]) {
    const context = { end, depth: 3, height: 3, charge: .9, distance: .95 };
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const flight = smash({ ...context, difficulty });
      assert.equal(flight.shot.finish, 'Por cuatro'); flight.advance();
      assert.deepEqual(flight.events.map(event => event.type), ['bounce']);
      assert.match(flight.rules.result?.reason ?? '', /^Por cuatro/);
      assert.equal(smash({ ...context, depth: 3.5, difficulty }).shot.finish, undefined);
    }
  }
});

test('randomized finish thresholds are bounded, stable through a stroke and shared by preview and selection', () => {
  const ball = new Ball(), player = { id: 0, x: -.95, y: -1.6, speed: 0 };
  ball.place(0, -1.6, 2.6);
  const rules = { bounces: 0, wallRebound: false }, command = { type: 'attack', charge: .8, aim: { x: 0, y: 1 } };
  const profiles = new Set(), velocities = new Set();
  for (let i = 0; i < 80; i++) {
    ball.launch({ x: 0, y: 0, z: 0 });
    const tuning = ShotSelector.shotTuning(player, ball), finish = tuning.finish;
    profiles.add(JSON.stringify(tuning));
    assert.ok(finish.netDistance >= 3.05 && finish.netDistance <= 3.35);
    assert.ok(finish.contactHeight >= 2.22 && finish.contactHeight <= 2.38);
    assert.ok(finish.charge >= .665 && finish.charge <= .735);
    assert.ok(finish.quality >= .77 && finish.quality <= .83);
    const preview = ShotSelector.finishStatus(player, ball, rules, command, -1);
    assert.equal(preview.ready, true);
    ball.advance(ball.position, ball.velocity, .01);
    assert.deepEqual(ShotSelector.shotTuning(player, ball), tuning, 'Advancing time must not reroll the thresholds.');
    assert.deepEqual(ShotSelector.finishStatus(player, ball, rules, command, -1), preview);
    const selected = new ShotSelector().choose(player, ball, rules, command, -1);
    assert.equal(selected.finish, preview.kind);
    assert.deepEqual(selected.velocity, preview.plan.velocity);
    velocities.add(JSON.stringify(selected.velocity));
  }
  assert.equal(profiles.size, 80); assert.equal(velocities.size, 80);
});

test('a planned smash finish can still be returned after its bounce before leaving the enclosure', () => {
  const flight = smash();
  for (let i = 0; i < 100 && !flight.events.length; i++) flight.physics.step(flight.ball, flight.rules, 1 / 120);
  assert.equal(flight.events[0]?.type, 'bounce'); assert.equal(flight.rules.result, null);
  assert.equal(flight.rules.hit({ id: 2, team: 1 }, flight.ball, 'Volley'), null);
  // The next hitter now owns the rally, and the previous smash's label is gone.
  assert.equal(flight.rules.lastTeam, 1);
  assert.equal(flight.rules.out({ axis: 'y', height: 4 }).winner, 0);
  assert.doesNotMatch(flight.rules.result.reason, /^Por (tres|cuatro)/);
});

test('leaving the enclosure before a legal bounce remains a loss, even after a smash', () => {
  for (const exit of [{ axis: 'x', height: 3 }, { axis: 'y', height: 4 }]) {
    const flight = smash();
    assert.deepEqual(flight.rules.out(exit), { type: 'point', winner: 1, reason: 'Ball out before a bounce', exit });
  }
});

test('assistance does not turn weak or stretched contacts into enclosure-clearing smashes', () => {
  for (const assistance of ['precise', 'balanced']) {
    const clean = smash({ assistance }); clean.advance(); assert.match(clean.rules.result.reason, /^Por cuatro/);
    const stretched = smash({ assistance, distance: 1.2 }); stretched.advance();
    assert.doesNotMatch(stretched.rules.result?.reason ?? '', /^Por (tres|cuatro)/);
  }
});
