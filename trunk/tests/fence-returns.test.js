import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './helpers/game-harness.js';
import AIController from '../js/AIController.js';
import RemoteController from '../js/RemoteController.js';
import AudioManager from '../js/AudioManager.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import MathUtils from '../js/MathUtils.js';
import Settings from '../js/Settings.js';

test('real keyboard fence shots create level-dependent scoring chances against active defenders', t => {
  let tracking = null;
  let random = MathUtils.seeded(23);
  t.mock.method(Math, 'random', () => random());
  t.mock.method(AudioManager.prototype, 'play', name => {
    if (tracking?.human && !tracking.reply && name === 'fence') tracking.fence = true;
  });
  const totals = {};
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const stats = { shots: 0, fence: 0, won: 0, legalReturns: 0, net: 0, out: 0, unreached: 0, errors: 0 };
    for (const end of [-1, 1]) for (const side of [-1, 1]) for (let seed = 1; seed <= 100; seed++) {
      random = MathUtils.seeded(seed * 371);
      const settings = new Settings(null);
      settings.set('difficulty', difficulty);
      // Measure AI differences at the same ball speed and with the same contact rules.
      Object.defineProperty(settings, 'preset', { value: { ...settings.preset, ballSpeed: 1, bodyHits: false } });
      const { game, advance, key } = harness({ settings }); game.start();
      try {
        key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85); game.ball.stop();
        if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
        game.setController(1, new RemoteController());
        const player = game.players[0]; player.place(-side * 2, end * 5); game.players[1].place(side * 3, end * 8);
        for (const opponent of game.players.slice(2)) {
          game.setController(opponent.id, new AIController(seed * 31 + opponent.id));
          // Start deep and in the assigned lane at either end so the Rulo can reach the mesh.
          opponent.place(end * opponent.lane * .65, -end * 8.8);
        }
        advance(.05);
        game.rules.beginServe({ id: 0, team: 0 }, 2.5, 2); game.rules.floor(-2, -end * 5);
        game.rules.hit({ id: 2, team: 1 }, { y: -end * 5 }, 'Lob');
        const start = { x: player.x + side * .9, y: end * 3.5, z: 3.1 }, contact = { x: start.x, y: player.y, z: 2.5 };
        game.ball.place(start.x, start.y, start.z); game.ball.launch(PhysicsWorld.solve(start, contact, .3));
        const sideways = side * game.viewSign < 0 ? 'ArrowLeft' : 'ArrowRight';
        tracking = { human: false, fence: false, reply: null, point: null, legal: false };
        const current = tracking;
        game.on('hit', shot => {
          if (shot.playerId === 0) { assert.equal(shot.name, 'Rulo'); current.human = true; }
          else if (shot.playerId >= 2 && !current.reply) { current.reply = shot; current.fence ||= shot.afterFence; }
        });
        game.on('point', result => { current.point = result; });
        key('keydown', 'Space'); key('keydown', 'ArrowUp'); key('keydown', sideways); advance(.3);
        key('keyup', 'Space'); key('keyup', 'ArrowUp'); key('keyup', sideways);
        for (let step = 0; step < 140 && !current.point && !current.legal; step++) {
          advance(.05);
          current.fence ||= current.human && !current.reply && game.ball.fenceContacts > 0;
          current.legal ||= Boolean(current.reply && game.rules.lastTeam === 1 && game.rules.landed);
        }
        stats.shots++;
        assert.ok(current.human && (current.legal || current.point), JSON.stringify({ difficulty, end, side, seed, current, snapshot: game.snapshot() }));
        if (!current.fence) continue;
        stats.fence++; stats.won += current.point?.team === 0; stats.legalReturns += current.legal;
        stats.unreached += !current.reply; stats.errors += !!current.reply?.contactError;
        stats.net += current.point?.reason === 'Ball hit the net';
        stats.out += ['Glass or fence before the floor', 'Return hit your own fence', 'Ball out before a bounce'].includes(current.point?.reason);
        if (current.point?.team === 0) assert.ok(current.point.reason !== 'Consecutive team contact');
      } finally { game.dispose(); tracking = null; }
    }
    totals[difficulty] = stats;
    assert.ok(stats.fence >= 160, JSON.stringify(stats));
    assert.equal(stats.legalReturns + stats.won, stats.fence, 'Every fence shot must have a resolved return or scoring outcome.');
  }
  console.log('Fence return calibration:', JSON.stringify(totals));
  for (const [level, stats] of Object.entries(totals)) {
    const rate = stats.won / stats.fence, goal = { easy: .30, medium: .25, hard: .20 }[level];
    assert.ok(Math.abs(rate - goal) < .08, JSON.stringify({ level, stats, goal }));
    assert.ok(stats.legalReturns > 0 && stats.net > 0 && stats.out > 0, JSON.stringify(totals));
  }
  assert.ok(totals.easy.won > totals.medium.won && totals.medium.won > totals.hard.won, JSON.stringify(totals));
});
