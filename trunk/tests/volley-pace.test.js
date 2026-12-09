import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import Ball from '../js/Ball.js';
import MathUtils from '../js/MathUtils.js';
import harness from './helpers/game-harness.js';

test('short angled net volleys launch quicker toward the same spot while deeper volleys retain their pace', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const depth of [1.2, 4.5]) {
      const ball = new Ball(); ball.place(side * .72, end * depth, 1.3);
      const shot = new ShotSelector(1).choose({ x: 0, y: ball.y, speed: 0 }, ball,
        { bounces: 0, wallRebound: false },
        { type: 'attack', charge: .35, aim: { x: side * .8, y: -end * .5 } }, end);
      const pace = Math.hypot(shot.velocity.x, shot.velocity.y);
      assert.equal(shot.name, 'Volley');
      if (depth === 1.2) {
        // The previous tuning launched this contact at 9.08 m/s.
        assert.ok(pace > 11 && pace < 11.6, `${pace}`);
        assert.ok(Math.abs(shot.target.y + end * 2.443723953571171) < 1e-9);
        assert.ok(Math.abs(shot.target.x - side * 4.29731541705295) < 1e-9);
      } else {
        assert.ok(pace > 14.49 && pace < 14.51, `${pace}`);
      }
    }
  }
});

test('quicker net volleys still clear the net and bounce at their intended placement, including low contacts', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const depth of [1.2, 2.5, 3.5]) {
    for (const height of [.35, .6, 1.3, 1.75]) for (const type of ['neutral', 'attack']) {
      for (const assistance of ['precise', 'balanced']) {
        const ball = new Ball(); ball.place(side * .72, end * depth, height);
        const shot = new ShotSelector(1).choose({ x: 0, y: ball.y, speed: 0 }, ball,
          { bounces: 0, wallRebound: false },
          { type, charge: .35, aim: { x: side * .8, y: type === 'attack' ? -end * .5 : 0 } }, end, assistance);
        const events = [];
        const rules = { result: null, net() { events.push('net'); }, wall() { events.push('wall'); },
          floor(x, y) { events.push({ x, y }); } };
        const physics = new PhysicsWorld(new Court());
        ball.launch(shot.velocity, shot.spin);
        let steps = 0;
        for (; steps < 360 && !events.length; steps++) physics.step(ball, rules, 1 / 120);
        const diagnostic = JSON.stringify({ end, side, depth, height, type, assistance, events, shot });
        assert.equal(typeof events[0], 'object', diagnostic);
        assert.ok(events[0].y * end < 0, diagnostic);
        assert.ok(Math.hypot(events[0].x - shot.target.x, events[0].y - shot.target.y) < .02, diagnostic);
        if (depth === 1.2 && height === .6) assert.ok(steps / 120 < .9, diagnostic);
      }
    }
  }
});

test('active defenders need deeper coverage on Easy to return a fast angled keyboard volley', t => {
  for (const [difficulty, defenderDepth, coverage, canReturn] of [
    ['easy', 2.5, 1, false], ['easy', 4.5, 1, false], ['easy', 5.5, 2.9, true], ['hard', 4.5, 1, true]
  ]) {
    const random = t.mock.method(Math, 'random', MathUtils.seeded(23));
    const { game, key, advance, settings } = harness();
    try {
      settings.set('difficulty', difficulty);
      Object.defineProperty(settings, 'preset', { value: { ...settings.preset, ballSpeed: 1, bodyHits: false } });
      game.ball.speed = 1;
      game.start(); key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
      assert.equal(game.phase, 'rally');
      const player = game.players[0], end = game.score.end(0);
      player.place(0, end * 1.2);
      game.players[1].place(-3, end * 5);
      for (const opponent of game.players.slice(2)) {
        assert.equal(opponent.controller.kind, 'ai');
        opponent.place(end * opponent.lane * coverage, -end * defenderDepth);
      }
      game.rules.beginServe({ id: 2, team: 1 }, 2.5, 0); game.rules.floor(-2, end * 5);
      game.rules.hit(player, { y: end * 5 }); game.rules.hit({ id: 2, team: 1 }, { y: -end * 5 });
      game.ball.place(.72, end * 1.2, 1.3); game.ball.launch({ x: 0, y: end, z: 0 });
      game.ball.advance(game.ball.position, game.ball.velocity, .3);
      let contact, returnShot;
      game.on('hit', shot => {
        if (shot.playerId === 0) contact = { shot, pace: Math.hypot(game.ball.velocity.x, game.ball.velocity.y) };
        else if (contact) returnShot ??= shot;
      });
      key('keydown', 'Space'); key('keydown', 'ArrowRight');
      const forward = end < 0 ? 'ArrowUp' : 'ArrowDown';
      key('keydown', forward);
      advance(.05); key('keyup', 'Space'); advance(.05);
      assert.equal(contact?.shot.name, 'Volley');
      assert.equal(contact.shot.contactError, null);
      assert.ok(contact.pace > 10.8 && contact.pace < 11.5, JSON.stringify(contact));
      key('keyup', 'ArrowRight'); key('keyup', forward);
      for (let frame = 0; frame < 32 && game.phase === 'rally' && !returnShot; frame++) advance(.05);
      const diagnostic = JSON.stringify({ difficulty, defenderDepth, returnShot, snapshot: game.snapshot() });
      if (!canReturn) {
        assert.equal(returnShot, undefined, diagnostic);
        assert.equal(game.rules.result?.reason, 'Double bounce', diagnostic);
        assert.equal(game.rules.result.winner, 0, diagnostic);
      } else {
        assert.ok(returnShot?.playerId >= 2, diagnostic);
        assert.equal(game.rules.result, null, diagnostic);
      }
    } finally { game.dispose(); random.mock.restore(); }
  }
});
