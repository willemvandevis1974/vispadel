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
import Player from '../js/Player.js';

function context(end = -1, difficulty = 'medium') {
  return { name: 'Lob', player: { team: 0 }, end, quality: .9, difficulty,
    opponents: [{ id: 2, team: 1, x: 2, y: -end * 3 }, { id: 3, team: 1, x: -2, y: -end * 5 }] };
}

test('all AI levels vary placement, with more attackable mistakes on Easy and some remaining on Extreme', () => {
  const counts = {};
  for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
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
  for (const [easier, harder] of [['easy', 'medium'], ['medium', 'hard'], ['hard', 'extreme']]) {
    assert.ok(counts[easier].short > counts[harder].short, JSON.stringify(counts));
    assert.ok(counts[easier].loose > counts[harder].loose, JSON.stringify(counts));
  }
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
    for (const difficulty of ['medium', 'hard', 'extreme']) assert.deepEqual(shot(-1, difficulty, new ShotSelector(71), 'defense', kind).result, easy);
  }
});

test('AI movement uses the level cap and brakes before reversing, with regular movement for human controls', () => {
  for (const [kind, difficulty, limit] of [
    ['ai', 'easy', 2], ['ai', 'medium', 2.5], ['ai', 'hard', 3.4], ['ai', 'extreme', 4.4], ['human', 'easy', 4.4]
  ]) {
    let direction = 1;
    const controller = { kind, reset() {}, sample: () => ({ move: { x: 0, y: direction }, aim: { x: 0, y: 0 } }) };
    const player = new Player({ id: 2, team: 1, lane: -1, controller });
    player.place(2, 1);
    const tick = () => player.update({ end: 1, phase: 'rally', difficulty }, 1 / 120, 'balanced');
    for (let frame = 0; frame < 100; frame++) tick();
    assert.ok(Math.abs(player.speed - limit) < .001);
    direction = -1;
    for (let frame = 0; frame < 6; frame++) tick();
    assert.ok(player.velocity.y > 0);
    for (let frame = 0; frame < 24; frame++) tick();
    assert.ok(player.velocity.y < -limit * .89);
  }
});

test('an easy AI smash keeps its stroke and loses pace while a hard AI can use more charge', () => {
  const { ball, player } = shot(-1, 'easy');
  ball.place(.72, -4.5, 2.5);
  const attacker = { ...player, y: -4.5 };
  const rules = { bounces: 1, wallRebound: false };
  const command = { type: 'attack', charge: .9, aim: { x: 0, y: .3 } };
  const smash = difficulty => new ShotSelector(71).choose(attacker, ball, rules, command, -1, 'balanced', { difficulty });
  const easy = smash('easy'), medium = smash('medium'), hard = smash('hard');
  for (const result of [easy, medium, hard]) assert.equal(result.name, 'Smash');
  assert.ok(easy.power < medium.power && medium.power < hard.power);
  assert.ok(Math.abs(easy.velocity.y) < Math.abs(medium.velocity.y) && Math.abs(medium.velocity.y) < Math.abs(hard.velocity.y));
});

test('difficulty resolves the four presets and an independent partner level persists', () => {
  let saved = null; const storage = { getItem: () => saved, setItem: (_key, value) => { saved = value; } };
  const settings = new Settings(storage); assert.equal(settings.get('difficulty'), 'easy');
  for (const [difficulty, assistance, swingBuffer, aiDifficulty, ballSpeed, bodyHits] of [
    ['easy', 'balanced', .20, 'easy', 1, false],
    ['medium', 'balanced', .16, 'medium', 1.10, false],
    ['hard', 'balanced', .12, 'hard', 1.20, true],
    ['extreme', 'precise', .08, 'extreme', 1.30, true]
  ]) {
    settings.set('difficulty', difficulty);
    assert.deepEqual(settings.preset, { assistance, swingBuffer, aiDifficulty, ballSpeed, bodyHits });
    const restored = new Settings(storage);
    assert.equal(restored.get('difficulty'), difficulty); assert.deepEqual(restored.preset, settings.preset);
    assert.equal(restored.partnerDifficulty, aiDifficulty);
  }
  for (const invalid of ['impossible', 'constructor', true, null]) {
    settings.set('difficulty', invalid); assert.equal(settings.get('difficulty'), 'extreme');
    saved = JSON.stringify({ difficulty: invalid }); assert.equal(new Settings(storage).get('difficulty'), 'easy');
  }
  settings.set('partnerDifficulty', 'easy');
  settings.set('participation', 'watch');
  const restored = new Settings(storage);
  assert.equal(restored.get('participation'), 'watch');
  assert.equal(restored.partnerDifficulty, 'easy');
  assert.equal(restored.preset.aiDifficulty, 'extreme');
  restored.set('partnerDifficulty', 'match');
  assert.equal(restored.partnerDifficulty, 'extreme');
});
