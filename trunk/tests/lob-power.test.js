import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import CourtView from '../js/CourtView.js';
import Ball from '../js/Ball.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import InputManager from '../js/InputManager.js';
import KeyboardController from '../js/KeyboardController.js';
import Player from '../js/Player.js';

test('keyboard crosscourt lobs from wide positions bounce deep in the opposite lane', () => {
  for (const end of [-1, 1]) for (const keepNear of [false, true]) for (const side of [-1, 1]) {
    for (const assistance of ['precise', 'balanced']) for (const width of [2.5, 4.2]) {
      for (const depth of [3, 7, 9.5]) for (const height of [.6, 2.4]) {
        globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
        const view = new CourtView(); view.update(keepNear, end);
        const input = new InputManager(() => {}, () => {}, () => true, view);
        const controller = new KeyboardController(input);
        const player = new Player({ id: 0, team: 0, lane: side, name: 'Test', sprite: 'pip', controller });
        player.place(side * (width - .72), end * depth); input.enabled = true;
        try {
          const ball = new Ball(); ball.place(side * width, end * depth, height);
          const context = { player, ball, phase: 'rally', end };
          const key = (type, code) => {
            const event = new Event(type, { cancelable: true });
            Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
          };
          key('keydown', end * view.sign < 0 ? 'ArrowDown' : 'ArrowUp');
          key('keydown', side * view.sign > 0 ? 'ArrowLeft' : 'ArrowRight');
          key('keydown', 'Space'); player.update(context, .5, assistance);
          key('keyup', 'Space'); player.update(context, 1 / 120, assistance);
          assert.equal(player.pending.type, 'defense'); assert.equal(player.speed, 0);

          const court = new Court(), score = new Scoreboard(), events = [];
          if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
          const rules = new RallyRules(court, score);
          rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
          const shot = new ShotSelector(23).choose(player, ball, rules, player.pending, end, assistance);
          assert.equal(shot.name, 'Lob');
          rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
          const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }));
          for (let i = 0; i < 600 && !rules.result && !events.length; i++) physics.step(ball, rules, 1 / 120);
          const diagnostic = JSON.stringify({ end, keepNear, side, assistance, width, depth, height, events, result: rules.result });
          assert.equal(events[0]?.type, 'bounce', diagnostic);
          assert.ok(events[0].x * side < -2.5, diagnostic);
          assert.ok(events[0].y * end < -7 && Math.abs(events[0].y) < Court.HALF_LENGTH, diagnostic);
          assert.equal(rules.result, null, diagnostic);
        } finally { controller.dispose(); input.dispose(); }
      }
    }
  }
});

test('lob lateral aim is gradual through a full backward diagonal and stays straight at zero', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const assistance of ['precise', 'balanced']) {
    const ball = new Ball(); ball.place(side * 4.2, end * 7, 1);
    const player = { x: ball.x - side * .72, y: ball.y, speed: 0 };
    const shot = amount => new ShotSelector(23).choose(player, ball, { bounces: 1, wallRebound: false },
      { type: 'defense', charge: .5, aim: { x: -side * Math.SQRT1_2 * amount, y: end * Math.SQRT1_2 * amount } }, end, assistance);
    assert.equal(shot(0).velocity.x, 0);
    const distance = amount => (ball.x - shot(amount).target.x) * side;
    assert.ok(distance(.25) > 0 && distance(.5) > distance(.25) && distance(1) > distance(.5));
    assert.ok(Math.abs(distance(.5) - 2 * distance(.25)) < 1e-10);
    assert.ok(shot(1).target.x * side < -2.5);
  }
});

test('keyboard lobs can go long from forward positions, while less power and back-glass lobs bounce legally', () => {
  for (const end of [-1, 1]) for (const keepNear of [false, true]) {
    for (const assistance of ['precise', 'balanced']) for (const depth of [2, 5, 7, 9.5]) {
      for (const charge of [.6, 1]) for (const diagonal of [false, true]) {
        globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
        const view = new CourtView(); view.update(keepNear, end);
        const input = new InputManager(() => {}, () => {}, () => true, view);
        const controller = new KeyboardController(input);
        const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller });
        player.place(-.72, end * depth); input.enabled = true;
        try {
          const ball = new Ball(); ball.place(0, end * depth, 1);
          const context = { player, ball, phase: 'rally', end };
          const key = (type, code) => {
            const event = new Event(type, { cancelable: true });
            Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
          };
          key('keydown', end * view.sign < 0 ? 'ArrowDown' : 'ArrowUp');
          if (diagonal) key('keydown', 'ArrowRight');
          key('keydown', 'Space'); player.update(context, charge, assistance);
          key('keyup', 'Space'); player.update(context, 1 / 120, assistance);
          assert.equal(player.pending.type, 'defense'); assert.equal(player.speed, 0);

          const court = new Court(), score = new Scoreboard(), events = [];
          if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
          const rules = new RallyRules(court, score);
          rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
          const shot = new ShotSelector(23).choose(player, ball, rules, player.pending, end, assistance);
          assert.equal(shot.name, 'Lob');
          rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
          const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }));
          for (let i = 0; i < 600 && !rules.result && !events.length; i++) physics.step(ball, rules, 1 / 120);
          const diagnostic = JSON.stringify({ end, keepNear, assistance, depth, charge, diagonal, events, result: rules.result });
          if (charge === 1 && depth < 8) {
            assert.equal(rules.result?.winner, 1, diagnostic);
            assert.equal(rules.landed, false, diagnostic);
            assert.ok(['Glass or fence before the floor', 'Ball out before a bounce'].includes(rules.result?.reason), diagnostic);
            if (depth === 7) assert.equal(events[0]?.type, 'glass', diagnostic);
            if (depth === 2) assert.equal(rules.result?.reason, 'Ball out before a bounce', diagnostic);
          } else {
            assert.equal(events[0]?.type, 'bounce', diagnostic);
            assert.ok(events[0].y * end < 0 && Math.abs(events[0].y) < Court.HALF_LENGTH, diagnostic);
            assert.equal(rules.result, null, diagnostic);
          }
        } finally { controller.dispose(); input.dispose(); }
      }
    }
  }
});

test('extra lob power increases travel gradually and full-power range follows the contact position', () => {
  for (const end of [-1, 1]) {
    let previousDepth = 0;
    for (const charge of [.6, .7, .8, .9, 1]) {
      const ball = new Ball(); ball.place(0, end * 5, 1);
      const shot = new ShotSelector(23).choose({ x: -.72, y: ball.y, speed: 0 }, ball,
        { bounces: 1, wallRebound: false }, { type: 'defense', charge, aim: { x: 0, y: end } }, end);
      const landing = PhysicsWorld.trajectory(ball.position, shot.velocity, 2.45).position;
      assert.ok(-end * landing.y > previousDepth);
      previousDepth = -end * landing.y;
    }
    const ranges = [2, 5, 9.5].map(depth => {
      const ball = new Ball(); ball.place(0, end * depth, 1);
      const shot = new ShotSelector(23).choose({ x: -.72, y: ball.y, speed: 0 }, ball,
        { bounces: 1, wallRebound: false }, { type: 'defense', charge: 1, aim: { x: 0, y: end } }, end);
      return depth - end * PhysicsWorld.trajectory(ball.position, shot.velocity, 2.45).position.y;
    });
    assert.ok(Math.max(...ranges) - Math.min(...ranges) < 1e-10);
  }
});
