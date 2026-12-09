import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import Ball from '../js/Ball.js';
import InputManager from '../js/InputManager.js';
import KeyboardController from '../js/KeyboardController.js';
import Player from '../js/Player.js';
import CourtView from '../js/CourtView.js';

function drive(aimX, speed = 0, assistance = 'balanced', end = -1) {
  const ball = new Ball(); ball.place(0, end * 5, 1);
  return new ShotSelector(23).choose({ x: -.72, y: ball.y, speed }, ball,
    { bounces: 1, wallRebound: false },
    { type: 'attack', charge: .3, aim: { x: aimX, y: 0 } }, end, assistance);
}

test('outward aim stays outward from either sideline across ordinary shot families and assistance modes', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const width of [2.5, 4.7]) {
    for (const depth of [3, 7]) for (const height of [1, 2.4]) for (const bounces of [0, 1]) {
      for (const assistance of ['precise', 'balanced']) for (const type of ['neutral', 'attack', 'defense']) {
        for (const charge of [.1, .6]) for (const amount of [.25, Math.SQRT1_2, 1]) {
          const ball = new Ball(); ball.place(side * width, end * depth, height);
          const player = { x: ball.x - side * .72, y: ball.y, speed: 0 };
          const shot = new ShotSelector(23).choose(player, ball, { bounces, wallRebound: false },
            { type, charge, aim: { x: side * amount, y: type === 'defense' ? end * .7 : -end * .7 } }, end, assistance);
          const diagnostic = JSON.stringify({ end, side, width, depth, height, bounces, assistance, type, charge, amount, shot });
          assert.ok(shot.velocity.x * side > 0, diagnostic);
          assert.ok((shot.target.x - ball.x) * side > 0, diagnostic);
          assert.ok(Math.abs(shot.target.x) < Court.HALF_WIDTH - Court.BALL_RADIUS, diagnostic);
        }
      }
    }
  }
});

test('straight aim follows the contact line and analog aim stays gradual away from the centre', () => {
  for (const side of [-1, 1]) for (const assistance of ['precise', 'balanced']) {
    const ball = new Ball(); ball.place(side * 3, -7, 1);
    const player = { x: ball.x - side * .72, y: ball.y, speed: 0 };
    const shot = amount => new ShotSelector(23).choose(player, ball, { bounces: 1, wallRebound: false },
      { type: 'neutral', charge: .3, aim: { x: side * amount, y: 0 } }, -1, assistance);
    assert.equal(shot(0).velocity.x, 0);
    const small = (shot(.25).target.x - ball.x) * side, medium = (shot(.5).target.x - ball.x) * side;
    assert.ok(small > 0 && medium > small && (shot(1).target.x - ball.x) * side > medium);
    assert.ok(Math.abs(small * 2 - medium) < 1e-10);
    assert.ok(shot(-1).target.x * side < 0, 'Full inward aim still opens a crosscourt shot.');
  }
});

test('Space plus outward aim physically bounces down the sideline at both ends', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const depth of [3, 7]) for (const assistance of ['precise', 'balanced']) {
      globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
      const view = new CourtView(); view.update(end);
      const input = new InputManager(() => {}, () => {}, () => true, view), controller = new KeyboardController(input);
      const player = new Player({ id: 0, team: 0, lane: side, name: 'Test', sprite: 'pip', controller });
      player.place(side * 3, end * depth); input.enabled = true;
      try {
        const key = (type, code) => {
          const event = new Event(type, { cancelable: true }); Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
        };
        const ball = new Ball(); ball.place(player.x + side * .72, player.y, 1);
        const context = { player, ball, phase: 'rally', end };
        key('keydown', side * view.sign > 0 ? 'ArrowRight' : 'ArrowLeft'); key('keydown', 'Space');
        player.update(context, .3, assistance); key('keyup', 'Space'); player.update(context, 1 / 120, assistance);
        assert.equal(player.pending.type, 'neutral'); assert.equal(player.speed, 0);
        const court = new Court(), score = new Scoreboard(), events = [];
        if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
        const rules = new RallyRules(court, score);
        rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
        const shot = new ShotSelector(23).choose(player, ball, rules, player.pending, end, assistance);
        rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
        const startX = ball.x;
        const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
        for (let i = 0; i < 600 && !rules.result && !events.length; i++) physics.step(ball, rules, 1 / 120);
        const diagnostic = JSON.stringify({ end, side, depth, assistance, events, result: rules.result });
        assert.equal(events[0]?.type, 'bounce', diagnostic);
        assert.ok(events[0].y * end < 0 && (events[0].x - startX) * side > .2, diagnostic);
        assert.equal(rules.result, null, diagnostic);
      } finally { controller.dispose(); input.dispose(); }
    }
  }
});

test('clean partial sideways and diagonal aim still offer 10–20% more angle at either end', () => {
  for (const end of [-1, 1]) for (const aim of [-Math.SQRT1_2, -.5, .5, Math.SQRT1_2]) {
    for (const assistance of ['precise', 'balanced']) {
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

test('full sideways keyboard aim reaches side glass at either charge even off the sweet spot', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const assistance of ['precise', 'balanced']) {
    for (const depth of [5, 7]) for (const charge of [.35, 1]) for (const contact of [.72, 1.05]) {
      globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
      const view = new CourtView(); view.update(end);
      const input = new InputManager(() => {}, () => {}, () => true, view), controller = new KeyboardController(input);
      const player = new Player({ id: 0, team: 0, lane: side, name: 'Test', sprite: 'pip', controller });
      player.place(-side * 2.35, end * depth); input.enabled = true;
      try {
        const key = (type, code) => {
          const event = new Event(type, { cancelable: true }); Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
        };
        const court = new Court(), score = new Scoreboard(), ball = new Ball(), events = [];
        if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
        const rules = new RallyRules(court, score);
        ball.place(player.x - side * contact, player.y, 1);
        rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
        const context = { player, ball, phase: 'rally', end };
        key('keydown', 'Space'); key('keydown', side * view.sign > 0 ? 'ArrowRight' : 'ArrowLeft');
        player.update(context, charge, assistance); key('keyup', 'Space'); player.update(context, 1 / 120, assistance);
        assert.equal(player.pending.type, 'neutral');
        assert.equal(player.pending.charge, charge);
        const shot = new ShotSelector(23).choose(player, ball, rules, player.pending, end, assistance);
        rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
        const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
        for (let i = 0; i < 600 && !rules.result && events.length < 2; i++) physics.step(ball, rules, 1 / 120);
        const diagnostic = JSON.stringify({ end, side, assistance, depth, charge, contact, events });
        assert.deepEqual(events.map(event => event.type), ['bounce', 'glass'], diagnostic);
        assert.ok(events[0].x * side > (contact === .72 ? 4.2 : 3.8) && events[0].y * end < 0, diagnostic);
        assert.equal(events[1].axis, 'x', diagnostic);
        assert.ok(events[1].x * side > 4.9 && events[1].y * end <= -6, diagnostic);
        assert.equal(rules.result, null, diagnostic);
      } finally { controller.dispose(); input.dispose(); }
    }
  }
});

test('ordinary groundstrokes and volleys reach the mesh from central and crosscourt net positions', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const assistance of ['precise', 'balanced']) for (const x of [0, -side * 2.5]) {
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

test('midcourt Rulos bounce before reaching the fence across playable contact distances', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const x of [0, -side * 2.5, side * 2.5, side * 3.8]) {
    for (const depth of [4.5, 5, 5.5]) for (const height of [1.85, 2.4, 3.1]) {
      for (const assistance of ['precise', 'balanced']) for (const contact of [.72, .9, 1.05]) {
        const court = new Court(), score = new Scoreboard(), ball = new Ball(), events = [];
        if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
        const rules = new RallyRules(court, score);
        ball.place(x, end * depth, height);
        const player = { id: 0, team: 0, x: x - side * contact, y: ball.y, speed: 0 };
        rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
        const shot = new ShotSelector(23).choose(player, ball, rules,
          { type: 'attack', charge: .3, aim: { x: side * Math.SQRT1_2, y: -end * Math.SQRT1_2 } }, end, assistance);
        const smash = new ShotSelector(23).choose(player, ball, rules,
          { type: 'attack', charge: .6, aim: { x: side * Math.SQRT1_2, y: -end * Math.SQRT1_2 } }, end, assistance);
        rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
        let elapsed = 0;
        const physics = new PhysicsWorld(court, (type, point) => events.push({ type, time: elapsed, ...point }), () => .9);
        for (let i = 0; i < 600 && !rules.result && events.length < 2; i++) {
          elapsed += 1 / 120; physics.step(ball, rules, 1 / 120);
        }
        const diagnostic = JSON.stringify({ end, side, x, depth, height, assistance, contact, events, result: rules.result });
        assert.equal(shot.name, 'Rulo', diagnostic);
        assert.deepEqual(events.map(event => event.type), ['bounce', 'fence'], diagnostic);
        assert.ok(events.every(event => event.y * end < 0), diagnostic);
        assert.ok(events[1].x * side > 4.9 && Math.abs(events[1].y) < 6, diagnostic);
        assert.equal(rules.result, null, diagnostic);
        assert.ok(events[0].time <= .9 && events[1].time <= 1.2, diagnostic);
        assert.ok(Math.hypot(shot.velocity.x, shot.velocity.y) < Math.hypot(smash.velocity.x, smash.velocity.y),
          'The fence placement must retain a softer pace than a full smash.');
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
  assert.ok(drive(.85).target.x < drive(.925).target.x && drive(.925).target.x < drive(1).target.x);
  assert.ok(Math.abs(drive(1, 8).target.x - drive(0, 8).target.x - 3.5) < 1e-10);
});

test('well-positioned keyboard diagonals bounce legally then reach the side fence', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const assistance of ['precise', 'balanced']) {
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
