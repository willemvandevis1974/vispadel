import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import Ball from '../js/Ball.js';

function drive(aimX, speed = 0, assistance = 'balanced', end = -1) {
  const ball = new Ball(); ball.place(0, end * 5, 1);
  return new ShotSelector(23).choose({ x: -.72, y: ball.y, speed }, ball,
    { bounces: 1, wallRebound: false },
    { type: 'attack', charge: .3, aim: { x: aimX, y: 0 } }, end, assistance);
}

test('clean sideways and diagonal shots from the back offer 10–20% more angle at either end', () => {
  for (const end of [-1, 1]) for (const aim of [-1, -Math.SQRT1_2, .5, Math.SQRT1_2, 1]) {
    for (const assistance of ['precise', 'balanced', 'relaxed']) {
      const shot = drive(aim, 0, assistance, end);
      const angle = Math.atan(Math.abs(shot.velocity.x / shot.velocity.y));
      const previousAngle = Math.atan(Math.abs(aim * 3.5) / (Math.abs(shot.target.y) + 5));
      assert.ok(angle / previousAngle > 1.1 && angle / previousAngle < 1.2);
      assert.equal(Math.sign(shot.velocity.x), Math.sign(aim));
      assert.ok(Math.abs(shot.target.x) < Court.HALF_WIDTH);
    }
  }
  assert.equal(drive(0).velocity.x, 0, 'Straight aim stays straight.');
});

test('ordinary groundstrokes and volleys reach the mesh from central and crosscourt net positions', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const assistance of ['precise', 'balanced', 'relaxed']) for (const x of [0, -side * 2.5]) {
      for (const depth of [1.5, 3.5]) for (const height of [.6, 1.3]) for (const bounces of [0, 1]) {
        const court = new Court(), score = new Scoreboard(), ball = new Ball(), events = [];
        if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
        const rules = new RallyRules(court, score);
        ball.place(x, end * depth, height);
        // A good but imperfect contact: do not require the exact sweet spot.
        const player = { id: 0, team: 0, x: x - .9, y: ball.y, speed: 0 };
        rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
        rules.hit(player, ball);
        const shot = new ShotSelector(23).choose(player, ball, { bounces, wallRebound: false },
          { type: 'attack', charge: .35, aim: { x: side * Math.SQRT1_2, y: -end * Math.SQRT1_2 } }, end, assistance);
        ball.launch(shot.velocity, shot.spin);
        const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
        for (let i = 0; i < 600 && !rules.result && events.length < 2; i++) physics.step(ball, rules, 1 / 120);
        const diagnostic = JSON.stringify({ end, side, assistance, x, depth, height, bounces, events });
        assert.deepEqual(events.map(event => event.type), ['bounce', 'fence'], diagnostic);
        assert.ok(events[0].y * end < 0 && events[1].y * end < 0, diagnostic);
        assert.ok(events[1].x * side > 4.9 && Math.abs(events[1].y) < 6, diagnostic);
        assert.equal(rules.result, null, diagnostic);
      }
    }
  }
});

test('short fence angles require deliberate aim, good contact and net position; lobs stay deep', () => {
  function choose({ x = Math.SQRT1_2, depth = 3, speed = 0, type = 'attack' } = {}) {
    const ball = new Ball(); ball.place(0, -depth, 1);
    return new ShotSelector(23).choose({ x: -.72, y: ball.y, speed }, ball,
      { bounces: 1, wallRebound: false },
      { type, charge: .6, aim: { x, y: type === 'defense' ? -Math.SQRT1_2 : Math.SQRT1_2 } }, -1);
  }
  const cut = choose();
  assert.ok(cut.target.y < 3 && cut.target.x > 4);
  for (const context of [{ x: 0 }, { x: .3 }, { speed: 13 }, { depth: 5 }, { type: 'defense' }]) {
    assert.ok(choose(context).target.y > 7, JSON.stringify(context));
  }
  const partialContact = choose({ speed: 8 }), partialPosition = choose({ depth: 4.25 });
  for (const partial of [partialContact, partialPosition]) {
    assert.ok(partial.target.y > cut.target.y && partial.target.y < choose({ depth: 5 }).target.y);
    assert.ok(partial.target.x > 0 && partial.target.x < cut.target.x);
  }
});

test('the angle bonus fades with rushed contact and keeps analog aim proportional', () => {
  // Subtract the same seeded contact error to measure only deliberate aiming.
  const width = speed => drive(.5, speed).target.x - drive(0, speed).target.x;
  const clean = width(0), partial = width(5), rushed = width(8);
  assert.ok(clean > partial && partial > rushed);
  assert.ok(Math.abs(rushed - 1.75) < 1e-10, 'Rushed contacts retain their old aim range.');
  assert.ok(Math.abs(clean / rushed - 1.15) < 1e-10);
  assert.ok(Math.abs(drive(.25).target.x * 2 - drive(.5).target.x) < 1e-10);
});

test('well-positioned keyboard diagonals bounce legally then reach the side fence', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const assistance of ['precise', 'balanced', 'relaxed']) {
      const court = new Court(), score = new Scoreboard(), ball = new Ball(), events = [];
      if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
      const rules = new RallyRules(court, score);
      ball.place(-side * 3, end * .8, 2);
      const player = { id: 0, team: 0, x: ball.x - side * .72, y: ball.y, speed: 0 };
      rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
      rules.hit(player, ball);
      const shot = new ShotSelector(23).choose(player, ball, rules,
        { type: 'attack', charge: .3, aim: { x: side * Math.SQRT1_2, y: -end * Math.SQRT1_2 } }, end, assistance);
      ball.launch(shot.velocity, shot.spin);
      const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
      for (let i = 0; i < 600 && !rules.result && events.length < 2; i++) physics.step(ball, rules, 1 / 120);
      assert.deepEqual(events.map(event => event.type), ['bounce', 'fence'], JSON.stringify({ end, side, assistance, events }));
      assert.ok(events[0].y * end < 0);
      assert.ok(events[1].x * side > 4.9 && Math.abs(events[1].y) < 6);
      assert.equal(rules.result, null, 'The fence shot remains in play.');
    }
  }
});
