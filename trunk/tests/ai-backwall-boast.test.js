import test from 'node:test';
import assert from 'node:assert/strict';
import AIController from '../js/AIController.js';
import BackwallBoast from '../js/BackwallBoast.js';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import InterceptionPlanner from '../js/InterceptionPlanner.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Player from '../js/Player.js';
import RallyRules from '../js/RallyRules.js';
import Scoreboard from '../js/Scoreboard.js';
import ShotSelector from '../js/ShotSelector.js';

function fixture(seed, end = 1, side = 1, difficulty = 'easy') {
  const ai = new AIController(seed), ball = new Ball();
  const player = { id: 0, team: 0, lane: -end * side, x: side * 2.72, y: end * 8.2,
    speed: 4, velocity: { x: 0, y: end * 4 }, controller: ai };
  ball.place(side * 2, end * 9, .5); ball.launch({ x: 0, y: end * 3, z: 1 });
  ball.advance(ball.position, ball.velocity, .6);
  return { player, ball, end, difficulty, phase: 'rally', chaser: 0, intercept: ball.position,
    rules: { lastTeam: 1, bounces: 1, wallRebound: false, service: false } };
}
const sample = context => context.player.controller.sample(context, 1 / 120);
const choose = (context, command) => new ShotSelector().choose(context.player, context.ball, context.rules,
  { ...command.shot, aim: command.aim }, context.end, 'balanced', { difficulty: context.difficulty });

test('AI occasionally chooses a real backwall boast at either end and lane, across difficulties', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const difficulty of ['easy', 'medium', 'hard']) {
    let boasts = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const context = fixture(seed, end, side, difficulty), command = sample(context);
      assert.ok(command.shot, 'Declining a boast must still attempt the ordinary return.');
      const shot = choose(context, command);
      if (shot.name !== 'Contrapared') continue;
      boasts++;
      assert.equal(command.planted, true);
      assert.equal(command.shot.approach.speed, 4);
      assert.ok(shot.velocity.y * end > 0, 'Hit toward our own glass.');
      assert.equal(sample(context).shot, null, 'The same contact cannot fire twice.');
    }
    assert.ok(boasts >= 32 && boasts <= 88, `Boasts must stay rare even in ideal conditions: ${boasts}/400.`);
  }
});

test('AI boasts respect approach, teammate coverage, receiving rules, pressure and glass plans', () => {
  const variants = [
    f => { f.player.velocity.y = 0; f.player.speed = 0; },
    f => { f.player.velocity.y *= -1; },
    f => { f.rules.bounces = 0; },
    f => { f.rules.wallRebound = true; },
    f => { f.waitForBackGlass = true; },
    f => { f.rules.service = true; f.rules.landed = true; f.rules.receiver = 1; },
    f => { f.rules.service = true; f.rules.landed = false; f.rules.receiver = 0; },
    f => { f.rules.lastTeam = 0; },
    f => { f.chaser = 1; },
    f => { f.ball.place(2, 9, .5); f.ball.launch({ x: 0, y: 3, z: 1 }); },
    f => { f.player.y = 7; },
    f => { f.ball.advance({ x: 2, y: 9, z: 1.9 }, { x: 0, y: 3, z: 3 }, 0); },
    f => { f.ball.advance(f.ball.position, { x: 0, y: -3, z: 1 }, 0); },
    f => { f.player.controller.contactPressure = () => .9; }
  ];
  const eligible = fixture(21);
  assert.equal(choose(eligible, sample(eligible)).name, 'Contrapared', 'Exercise a seed that would otherwise boast.');
  for (const change of variants) {
    const context = fixture(21); change(context);
    const command = sample(context);
    assert.equal(command.shot?.approach, undefined, String(change));
    if (command.shot) assert.notEqual(choose(context, command).name, 'Contrapared', String(change));
  }
});

test('declining a boast stays fixed through the incoming shot instead of retrying every frame', () => {
  const context = fixture(1);
  const candidate = { type: 'defense', charge: .1, aim: { x: 0, y: 1 },
    approach: BackwallBoast.capture(context.player, context.ball, 1) };
  assert.notEqual(BackwallBoast.power(context.player, context.ball, context.rules, candidate, 1), null);
  for (let frame = 0; frame < 240; frame++) {
    const command = sample(context);
    assert.equal(command.shot?.approach, undefined);
    if (command.shot) assert.notEqual(choose(context, command).name, 'Contrapared');
    if (frame === 120) context.ball.collide(context.ball.position, context.ball.velocity);
  }
});

test('a moving AI chases, stops and returns through its back glass with live physics at both ends and lanes', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const score = new Scoreboard(); if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
    const court = new Court(), rules = new RallyRules(court, score), ball = new Ball();
    const player = new Player({ id: 0, team: 0, lane: -end * side, name: 'Test', sprite: 'pip', controller: new AIController(21) });
    player.place(side * 2.72, end * 7.8);
    rules.beginServe({ id: 2, team: 1 }, -side * 2, 0); rules.floor(side * 2, end * 5);
    rules.hit(player, { y: end * 5 }); rules.hit({ id: 2, team: 1 }, { y: -end * 5 }); rules.floor(side * 2, end * 7);
    ball.place(side * 2, end * 8.8, .65); ball.launch({ x: 0, y: end * 2, z: 1.8 });
    ball.advance(ball.position, ball.velocity, .5);
    let returned = false, glass = false, crossed = false, landed = false;
    const physics = new PhysicsWorld(court, (type, point) => {
      if (returned && type === 'glass' && point.axis === 'y' && point.y * end > 0) glass = true;
      if (returned && type === 'bounce' && point.y * end < 0) landed = true;
    }, () => .5);
    const planner = new InterceptionPlanner(), difficulty = 'hard';
    for (let step = 0; step < 420 && !rules.result && !landed; step++) {
      if (!returned) {
        const path = physics.predict(ball, end, 3.5, rules.bounces);
        const plan = planner.choose([player], path, ball, end, () => ({ path, difficulty }));
        player.update({ player, end, ball, rules, difficulty, phase: 'rally', ...plan }, 1 / 120, 'balanced');
        if (player.pending) {
          const pending = player.pending, shot = new ShotSelector().choose(player, ball, rules, pending, end);
          assert.equal(shot.name, 'Contrapared');
          assert.ok(pending.approach.speed > 1, 'Real AI footwork supplies the running power.');
          assert.equal(player.speed, 0, 'Stop for contact after capturing approach speed.');
          player.consumeShot(); assert.equal(rules.hit(player, ball, shot.name), null);
          ball.launch(shot.velocity, shot.spin); returned = true;
        }
      }
      physics.step(ball, rules, 1 / 120);
      if (returned && ball.y * end < 0) { assert.ok(glass, 'Reach our own back glass before crossing.'); crossed = true; }
    }
    assert.ok(returned && glass && crossed && landed, JSON.stringify({ end, side, returned, glass, crossed, landed, result: rules.result }));
    assert.equal(rules.result, null);
  }
});
