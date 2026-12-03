import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import AIController from '../js/AIController.js';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import RallyRules from '../js/RallyRules.js';
import Scoreboard from '../js/Scoreboard.js';

// Every statistic below measures the outgoing ball, not a random roll or a
// successful racket contact. Net/out errors must lose a real legal rally.
function returnTrial({ kind = 'routine', difficulty = 'easy', seed = 1, end = -1, side = 1, human = false, assistance = 'balanced' } = {}) {
  const tight = kind === 'corner', severe = tight || kind === 'severe', pressured = kind === 'pressured';
  const ball = new Ball(), player = { id: 2, team: 0, x: tight ? side * 4.1 : -.72,
    y: end * (tight ? 9.3 : 5), speed: severe ? 3 : 0, velocity: { x: 0, y: 0 } };
  player.controller = human ? { kind: 'human' } : new AIController(seed * 7919);
  ball.place(tight ? side * 4.86 : player.x + (severe ? 1.15 : pressured ? 1.05 : .72), player.y, tight ? .24 : .8);
  ball.launch({ x: 0, y: -end * (severe ? 20 : pressured ? 14 : 5), z: -1 });
  ball.advance(ball.position, ball.velocity, 1);
  if (tight) { ball.recordRebound('glass', 'x'); ball.recordRebound('glass', 'y'); }
  const rawPressure = kind === 'routine' ? 0 : pressured ? .6 : 1;
  if (!human) player.controller.contactPressure = (_p, _b, _r, level) => rawPressure * ({ easy: 1, medium: .82, hard: .66 }[level ?? difficulty]);
  const score = new Scoreboard('arcade'); if (end === 1) for (let i = 0; i < 6; i++) score.award(i % 2);
  const rules = new RallyRules(new Court(), score);
  rules.beginServe({ id: 0, team: 1 }, -side * 2.5, 2); rules.floor(side * 2, end * 5);
  const shot = new ShotSelector(human ? seed * 7919 : 23).choose(player, ball, rules,
    { type: human && severe ? 'attack' : 'defense', charge: human && severe ? .9 : .55, aim: { x: 0, y: end } }, end, assistance, { difficulty });
  rules.hit(player, ball, shot.name); ball.launch(shot.velocity, shot.spin);
  const events = [];
  const physics = new PhysicsWorld(new Court(), type => events.push(type), () => .9);
  for (let i = 0; i < 720 && !rules.result && !rules.landed; i++) physics.step(ball, rules, 1 / 120);
  return { shot, events, legal: rules.landed, failed: rules.result?.winner === 1, result: rules.result };
}

test('ordinary prepared returns stay dependable while pressure produces physical net and enclosure errors by level', () => {
  const totals = {};
  for (const difficulty of ['easy', 'medium', 'hard']) for (const kind of ['routine', 'pressured', 'severe', 'corner']) {
    const stats = { cases: 0, failed: 0, net: 0, out: 0, errors: 0 };
    for (let seed = 1; seed <= 1000; seed++) {
      const trial = returnTrial({ difficulty, kind, seed, end: seed % 2 ? -1 : 1, side: seed % 4 < 2 ? -1 : 1 });
      stats.cases++; stats.failed += trial.failed; stats.net += trial.events.includes('net'); stats.errors += !!trial.shot.contactError;
      stats.out += ['Glass or fence before the floor', 'Return hit your own fence', 'Ball out before a bounce'].includes(trial.result?.reason);
      assert.ok(trial.legal || trial.failed, JSON.stringify({ difficulty, kind, seed, trial }));
    }
    totals[`${difficulty}/${kind}`] = stats;
    if (kind === 'routine') assert.equal(stats.failed, 0, JSON.stringify(stats));
  }
  console.log('Return error calibration:', JSON.stringify(totals));
  for (const kind of ['pressured', 'severe', 'corner']) {
    const easy = totals[`easy/${kind}`], medium = totals[`medium/${kind}`], hard = totals[`hard/${kind}`];
    assert.ok(easy.failed > medium.failed && medium.failed > hard.failed, JSON.stringify(totals));
    assert.ok(easy.out > 0, JSON.stringify(totals));
    const ranges = kind === 'pressured' ? [[.15, .25], [.08, .15], [.03, .08]] : [[.35, .55], [.18, .35], [.10, .20]];
    for (const [index, stats] of [easy, medium, hard].entries()) {
      const rate = stats.failed / stats.cases;
      assert.ok(rate >= ranges[index][0] && rate <= ranges[index][1], JSON.stringify({ kind, stats, range: ranges[index] }));
    }
  }
  assert.ok(totals['easy/pressured'].net > 0);
});

test('human mishits can physically hit the net or enclosure, with independent assistance and AI difficulty', () => {
  const totals = {};
  for (const assistance of ['balanced', 'precise']) {
    const stats = { failed: 0, net: 0, out: 0 };
    for (let seed = 1; seed <= 500; seed++) {
      const trial = returnTrial({ human: true, kind: 'severe', assistance, seed });
      stats.failed += trial.failed; stats.net += trial.events.includes('net');
      stats.out += trial.result?.reason === 'Glass or fence before the floor';
      if (seed <= 20) assert.deepEqual(returnTrial({ human: true, kind: 'severe', assistance, seed, difficulty: 'hard' }), trial);
      assert.ok(returnTrial({ human: true, assistance, seed }).legal, 'Clean defensive touches must remain playable.');
    }
    totals[assistance] = stats;
    assert.ok(stats.net > 0 && stats.out > 0, JSON.stringify(totals));
  }
  assert.ok(totals.precise.failed > totals.balanced.failed, JSON.stringify(totals));
  console.log('Human contact errors:', JSON.stringify(totals));
});
