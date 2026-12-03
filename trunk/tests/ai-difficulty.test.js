import test from 'node:test';
import assert from 'node:assert/strict';
import AIShotVariation from '../js/AIShotVariation.js';
import ShotSelector from '../js/ShotSelector.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Settings from '../js/Settings.js';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';

function context(end = -1, difficulty = 'medium') {
  return { name: 'Lob', player: { team: 0 }, end, quality: .9, difficulty,
    opponents: [{ id: 2, team: 1, x: 2, y: -end * 3 }, { id: 3, team: 1, x: -2, y: -end * 5 }] };
}

test('all AI levels vary placement, with more attackable mistakes on Easy and some remaining on Hard', () => {
  const counts = {};
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const variation = new AIShotVariation(71), stats = { short: 0, loose: 0, normal: 0 }, targets = new Set();
    for (let i = 0; i < 1200; i++) {
      const result = variation.vary({ x: 0, y: 8.45, z: .034 }, 2.45, context(-1, difficulty));
      if (result.mistake === 'short-lob') stats.short++;
      else if (result.mistake === 'loose-return') stats.loose++;
      else stats.normal++;
      assert.ok(Math.abs(result.target.x) <= 4.1 && result.target.y >= 1.2 && result.target.y <= 9.2);
      targets.add(JSON.stringify(result.target));
    }
    counts[difficulty] = stats;
    assert.ok(stats.normal > 100 && stats.short > 20 && stats.loose > 10, JSON.stringify({ difficulty, stats }));
    assert.ok(targets.size > 1100);
  }
  assert.ok(counts.easy.short > counts.medium.short && counts.medium.short > counts.hard.short, JSON.stringify(counts));
  assert.ok(counts.easy.loose > counts.medium.loose && counts.medium.loose > counts.hard.loose, JSON.stringify(counts));
});

test('AI variation is repeatable for a seed, mirrors at both ends and retains ordinary successful shots', () => {
  const near = new AIShotVariation(91), far = new AIShotVariation(91), replay = new AIShotVariation(91);
  for (let i = 0; i < 300; i++) {
    const a = near.vary({ x: .4, y: 8.45, z: .034 }, 2.45, context(-1));
    const b = far.vary({ x: .4, y: -8.45, z: .034 }, 2.45, context(1));
    assert.deepEqual(a, replay.vary({ x: .4, y: 8.45, z: .034 }, 2.45, context(-1)));
    assert.equal(a.target.x, b.target.x); assert.equal(a.target.y, -b.target.y);
    assert.equal(a.flight, b.flight); assert.equal(a.mistake, b.mistake);
  }
});

function shot(end, difficulty, selector = new ShotSelector(71), type = 'defense', controller = 'ai') {
  const ball = new Ball(); ball.place(.72, end * 8, .85);
  const player = { id: 0, team: 0, x: 0, y: end * 8, speed: 0, controller: { kind: controller } };
  const opponents = [{ id: 2, team: 1, x: 0, y: -end * 3 }, { id: 3, team: 1, x: -2, y: -end * 5 }];
  const result = selector.choose(player, ball, { bounces: 1, wallRebound: false },
    { type, charge: .55, aim: { x: .1, y: -end * .3 } }, end, 'balanced', { difficulty, opponents });
  return { ball, player, opponents, result };
}

test('short AI lobs physically clear the net, land legally and offer a real smash contact at either end', () => {
  for (const end of [-1, 1]) {
    const selector = new ShotSelector(71); let opportunities = 0;
    for (let i = 0; i < 100; i++) {
      const { ball, result } = shot(end, 'easy', selector);
      if (Math.abs(result.target.y) > 6.5) continue;
      const score = new Scoreboard(); if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
      const court = new Court(), rules = new RallyRules(court, score), events = [];
      rules.beginServe({ id: 2, team: 1 }, -2, 0); rules.floor(.72, end * 5);
      rules.hit({ id: 0, team: 0 }, ball); ball.launch(result.velocity, result.spin);
      const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
      let overhead = null;
      for (let step = 0; step < 400 && !rules.result && !events.some(e => e.type === 'bounce'); step++) {
        physics.step(ball, rules, 1 / 120);
        if (ball.y * end < -1 && Math.abs(ball.y) < 6 && ball.z > 2 && ball.z < 2.8 && ball.velocity.z < 0) overhead = ball.snapshot();
      }
      assert.ok(events.some(e => e.type === 'bounce' && e.y * end < 0), JSON.stringify({ end, result, events, ruling: rules.result }));
      assert.ok(!events.some(e => ['net', 'glass', 'fence'].includes(e.type)), JSON.stringify(events));
      if (overhead) {
        const incoming = new Ball(); incoming.place(overhead.x, overhead.y, overhead.z);
        const human = { x: overhead.x - .72, y: overhead.y, speed: 0, controller: { kind: 'human' } };
        const smash = new ShotSelector().choose(human, incoming, { bounces: 0, wallRebound: false },
          { type: 'attack', charge: .8, aim: { x: 0, y: end } }, -end);
        assert.equal(smash.name, 'Smash'); opportunities++;
      }
    }
    assert.ok(opportunities > 10, JSON.stringify({ end, opportunities }));
  }
});

test('loose returns travel within racket reach of an opposing player instead of always landing deep', () => {
  for (const end of [-1, 1]) {
    const selector = new ShotSelector(71); let gifts = 0;
    for (let i = 0; i < 200; i++) {
      const { ball, opponents, result } = shot(end, 'easy', selector, 'attack');
      if (Math.abs(result.target.y) > 7) continue;
      let reachable = false;
      for (let t = .2; t < 2; t += .02) {
        const p = PhysicsWorld.trajectory(ball.position, result.velocity, t).position;
        if (p.z < 0) break;
        if (p.z > .5 && p.z < 2.8 && opponents.some(other => Math.hypot(other.x - p.x, other.y - p.y) < 1.2)) reachable = true;
      }
      if (reachable) gifts++;
    }
    assert.ok(gifts > 15, JSON.stringify({ end, gifts }));
  }
});

test('AI difficulty does not change human, gamepad or remote shot selection', () => {
  for (const kind of ['human', 'gamepad', 'remote']) {
    const easy = shot(-1, 'easy', new ShotSelector(71), 'defense', kind).result;
    for (const difficulty of ['medium', 'hard']) assert.deepEqual(shot(-1, difficulty, new ShotSelector(71), 'defense', kind).result, easy);
  }
});

test('difficulty persists as one setting and resolves the four exact presets', () => {
  let saved = null; const storage = { getItem: () => saved, setItem: (_key, value) => { saved = value; } };
  const settings = new Settings(storage); assert.equal(settings.get('difficulty'), 'easy');
  for (const [difficulty, assistance, aiDifficulty, ballSpeed, bodyHits] of [
    ['easy', 'balanced', 'easy', 1, false],
    ['medium', 'balanced', 'medium', 1.10, false],
    ['hard', 'balanced', 'hard', 1.20, true],
    ['extreme', 'precise', 'hard', 1.30, true]
  ]) {
    settings.set('difficulty', difficulty);
    assert.deepEqual(settings.preset, { assistance, aiDifficulty, ballSpeed, bodyHits });
    const restored = new Settings(storage);
    assert.equal(restored.get('difficulty'), difficulty); assert.deepEqual(restored.preset, settings.preset);
  }
  for (const invalid of ['impossible', 'constructor', true, null]) {
    settings.set('difficulty', invalid); assert.equal(settings.get('difficulty'), 'extreme');
    saved = JSON.stringify({ difficulty: invalid }); assert.equal(new Settings(storage).get('difficulty'), 'easy');
  }
});
