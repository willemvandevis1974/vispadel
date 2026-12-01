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

function firstContact(ball, player, shot, end) {
  const court = new Court(), score = new Scoreboard(), events = [];
  if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
  const rules = new RallyRules(court, score);
  rules.beginServe({ id: 2, team: 1 }, 2.5, 0); rules.floor(-2, end * 5);
  rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
  const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }));
  for (let i = 0; i < 600 && !rules.result && !events.length; i++) physics.step(ball, rules, 1 / 120);
  return { contact: events[0], result: rules.result };
}

test('a quick backward Space tap bounces close to the net even from the back glass', () => {
  for (const end of [-1, 1]) for (const keepNear of [false, true]) {
    for (const assistance of ['precise', 'balanced']) for (const depth of [1.2, 3, 7, 9.5]) {
      for (const height of [.35, 1, 2.4]) for (const diagonal of [false, true]) {
        for (const wall of [false, true]) {
          globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
          const view = new CourtView(); view.update(keepNear, end);
          const input = new InputManager(() => {}, () => {}, () => true, view);
          const controller = new KeyboardController(input);
          const player = new Player({ id: 0, team: 0, lane: 1, name: 'Test', sprite: 'pip', controller });
          player.place(-.72, end * depth); input.enabled = true;
          try {
            const ball = new Ball(); ball.place(0, end * depth, height);
            const context = { player, ball, phase: 'rally', end };
            const key = (type, code) => {
              const event = new Event(type, { cancelable: true });
              Object.defineProperty(event, 'code', { value: code }); window.dispatchEvent(event);
            };
            key('keydown', end * view.sign < 0 ? 'ArrowDown' : 'ArrowUp');
            if (diagonal) key('keydown', 'ArrowRight');
            key('keydown', 'Space'); player.update(context, 1 / 60, assistance);
            key('keyup', 'Space'); player.update(context, 1 / 120, assistance);
            assert.equal(player.pending.type, 'defense');
            const shot = new ShotSelector(23).choose(player, ball, { bounces: 1, wallRebound: wall },
              player.pending, end, assistance);
            const { contact, result } = firstContact(ball, player, shot, end);
            const diagnostic = JSON.stringify({ end, keepNear, assistance, depth, height, diagonal, wall, contact, result });
            assert.equal(contact?.type, 'bounce', diagnostic);
            assert.ok(-end * contact.y >= .8 && -end * contact.y < 2, diagnostic);
            assert.equal(result, null, diagnostic);
          } finally { controller.dispose(); input.dispose(); }
        }
      }
    }
  }
});

test('defensive touch gains real landing depth gradually with charge before becoming a lob', () => {
  for (const end of [-1, 1]) for (const height of [.35, 1, 2.4]) for (const bounces of [0, 1]) {
    let previousDepth = 0;
    for (const charge of [0, .05, .1, .2, .3, .4]) {
      const ball = new Ball(); ball.place(0, end * 7, height);
      const player = { id: 0, team: 0, x: -.72, y: ball.y, speed: 0 };
      const shot = new ShotSelector(23).choose(player, ball, { bounces, wallRebound: false },
        { type: 'defense', charge, aim: { x: 0, y: end } }, end);
      const { contact, result } = firstContact(ball, player, shot, end);
      const diagnostic = JSON.stringify({ end, height, bounces, charge, contact, result });
      assert.equal(contact?.type, 'bounce', diagnostic);
      assert.equal(result, null, diagnostic);
      const depth = -end * contact.y;
      assert.ok(depth > previousDepth + .1, diagnostic);
      if (charge === 0) assert.ok(depth < 1.2, diagnostic);
      if (charge === .3) assert.ok(depth > 2.2, diagnostic);
      if (charge === .4) { assert.equal(shot.name, 'Lob'); assert.ok(depth > 7, diagnostic); }
      previousDepth = depth;
    }
  }
});
