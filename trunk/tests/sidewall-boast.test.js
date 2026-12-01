import test from 'node:test';
import assert from 'node:assert/strict';
import SidewallBoast from '../js/SidewallBoast.js';
import BackwallBoast from '../js/BackwallBoast.js';
import ShotSelector from '../js/ShotSelector.js';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import RallyRules from '../js/RallyRules.js';
import Scoreboard from '../js/Scoreboard.js';

function fixture(end = -1, side = 1, type = 'neutral', charge = .6, { width = 4.7, depth = 8, height = 1 } = {}) {
  const player = { id: 0, team: 0, x: side * (width - .72), y: end * depth, speed: 0 };
  const ball = new Ball(); ball.place(side * width, player.y, height); ball.launch({ x: 0, y: end * 2, z: 0 });
  ball.advance(ball.position, ball.velocity, .3);
  const rules = { lastTeam: 1, bounces: 1, wallRebound: false, service: false };
  const aim = { x: side * (type === 'neutral' ? 1 : Math.SQRT1_2),
    y: type === 'neutral' ? 0 : (type === 'attack' ? -end : end) * Math.SQRT1_2 };
  return { player, ball, rules, command: { type, charge, aim }, end, side };
}
const plan = f => SidewallBoast.plan(f.player, f.ball, f.rules, f.command, f.end);

test('60 cm is the exact sidewall limit, with deep position and deliberate outward aim', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    assert.ok(plan(fixture(end, side, 'neutral', .6, { width: 4.4 })));
    assert.equal(plan(fixture(end, side, 'neutral', .6, { width: 4.3999 })), null);
    const changes = [
      f => { f.player.y = end * (Court.SERVICE_LINE - .001); },
      f => { f.command.aim.x = -side; }, f => { f.command.aim.x = side * .64; },
      f => { f.rules.lastTeam = 0; }, f => { f.rules.result = { type: 'point' }; },
      f => { f.rules.service = true; f.rules.landed = false; f.rules.receiver = 0; },
      f => { f.rules.service = true; f.rules.landed = true; f.rules.receiver = 1; },
      f => { f.ball.stop(); },
      f => { f.ball.place(side * 4.7, end * 5.9, 1); f.ball.launch({ x: 0, y: 0, z: 0 }); },
      f => { f.ball.place(side * 4.7, end * 8, 3.1); f.ball.launch({ x: 0, y: 0, z: 0 }); }
    ];
    for (const change of changes) {
      const f = fixture(end, side); change(f);
      assert.equal(plan(f), null, `${end}, ${side}: ${change}`);
    }
    const f = fixture(end, side); f.player.y = end * Court.SERVICE_LINE;
    assert.ok(plan(f), 'The service line starts the deep-position zone.');
    f.rules.wallRebound = true; assert.ok(plan(f), 'A return after glass still allows a sidewall boast.');
    f.rules.bounces = 0; assert.ok(plan(f), 'The gesture also works on a rally volley.');
  }
});

test('aim chooses flat, neutral or lob independently of the shot button and charge', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const type of ['attack', 'neutral', 'defense']) {
    for (const charge of [.05, .3, .6, 1]) {
      const f = fixture(end, side, type, charge); f.command.type = 'attack';
      const shot = new ShotSelector().choose(f.player, f.ball, f.rules, f.command, end);
      assert.equal(shot.name, 'Sidewall boast'); assert.equal(shot.family, type);
      assert.equal(shot.trajectory, { attack: 'Flat', neutral: 'Neutral', defense: 'Lob' }[type]);
      assert.ok(shot.velocity.x * side > 0, 'Launch points into the nearby glass.');
      assert.ok(shot.velocity.y * end < 0, 'All variants travel forward along the court.');
      assert.ok(shot.target.x * side < 0, 'After the glass, the intended landing is crosscourt.');
    }
  }
});

function play(f) {
  const score = new Scoreboard('match'); if (f.end === 1) for (let i = 0; i < 4; i++) score.award(0);
  const court = new Court(), rules = new RallyRules(court, score), events = [];
  rules.beginServe({ id: 2, team: 1 }, -f.side * 2, 0); rules.floor(f.side * 2, f.end * 5);
  const shot = new ShotSelector().choose(f.player, f.ball, rules, f.command, f.end);
  assert.equal(shot.name, 'Sidewall boast');
  rules.hit(f.player, f.ball, shot.name); f.ball.launch(shot.velocity, shot.spin);
  const physics = new PhysicsWorld(court, (type, position) => events.push({ type, ...position }));
  let peak = 0, rebound = null;
  for (let time = 0; time < 4 && !rules.result && !rules.landed; time += 1 / 120) {
    physics.step(f.ball, rules, 1 / 120); peak = Math.max(peak, f.ball.z);
    if (!rebound && events.some(event => event.type === 'glass')) rebound = f.ball.velocity;
  }
  return { rules, events, peak, shot, rebound };
}

test('powered boasts physically hit own side glass then land diagonally across the net at either end and side', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const width of [4.4, 4.5, 4.9]) {
    for (const depth of [7.4, 9.2]) for (const height of (width === 4.4 ? [.3, 1] : [.3, 1, 1.8])) for (const charge of [.5, 1]) {
      const peaks = [];
      for (const type of ['attack', 'neutral', 'defense']) {
        const f = fixture(end, side, type, charge, { width, depth, height });
        const { rules, events, peak, rebound } = play(f), diagnostic = JSON.stringify({ end, side, width, depth, height, charge, type, events, result: rules.result });
        assert.equal(rules.result, null, diagnostic);
        assert.equal(events[0]?.type, 'glass', diagnostic); assert.equal(events[0]?.axis, 'x', diagnostic);
        assert.ok(events[0].y * end >= 6 && events[0].x * side > 4.4, diagnostic);
        assert.ok(Math.abs(rebound.x / rebound.y) > .6, `A pronounced crosscourt rebound: ${diagnostic}`);
        const bounce = events.find(event => event.type === 'bounce'); assert.ok(bounce, diagnostic);
        assert.ok(bounce.y * end < 0 && bounce.x * side < 0, diagnostic);
        assert.ok(!events.some(event => ['net', 'fence'].includes(event.type)), diagnostic);
        peaks.push(peak);
      }
      assert.ok(peaks[0] < peaks[1] && peaks[1] < peaks[2], JSON.stringify({ peaks, width, depth, height, charge }));
    }
  }
});

test('insufficient power physically hits the net or dies on our side, without assisted clearance', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const weak = play(fixture(end, side, 'attack', .35));
    assert.ok(weak.events.some(event => event.type === 'net'), JSON.stringify(weak.events));
    assert.equal(weak.rules.result?.winner, 1);
    for (const type of ['attack', 'neutral', 'defense']) {
      const tap = play(fixture(end, side, type, .05));
      assert.equal(tap.events[0].type, 'glass');
      assert.equal(tap.rules.result?.winner, 1); assert.equal(tap.rules.result?.reason, 'Ball bounced on your own side');
      assert.ok(tap.events.find(event => event.type === 'bounce').y * end > 0);
    }
  }
});

test('a pending sidewall opportunity uses only the remaining swing buffer and never widens the 60 cm contact zone', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const assistance of ['precise', 'balanced']) {
    const f = fixture(end, side, 'neutral', .6, { width: 4.1 });
    f.ball.launch({ x: side * 6, y: 0, z: 0 });
    const pending = { ...f.command, life: .07 };
    const opportunity = ShotSelector.sidewallStatus(f.player, f.ball, f.rules, pending, end, assistance);
    assert.ok(opportunity.wait > 0 && opportunity.wait <= .07);
    assert.equal(plan(f), null, 'The same contact still cannot boast before reaching the actual zone.');
    assert.notEqual(new ShotSelector().choose(f.player, f.ball, f.rules, pending, end, assistance).name, 'Sidewall boast');
    assert.equal(ShotSelector.sidewallStatus(f.player, f.ball, f.rules, { ...pending, life: .02 }, end, assistance), null);
    f.player.controller = { kind: 'ai' };
    assert.equal(ShotSelector.sidewallStatus(f.player, f.ball, f.rules, pending, end, assistance), null, 'AI timing stays unchanged.');
  }
});

test('sidewall timing does not wait through a bounce, for an unreachable ball, or for a ball moving away', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    for (const change of [
      f => { f.ball.launch({ x: -side * 6, y: 0, z: 0 }); },
      f => { f.player.x = side * 2; },
      f => { f.ball.place(side * 4.1, end * 8, .15); f.ball.launch({ x: side * 6, y: 0, z: -6 }); },
      f => { f.command.aim.x = -side; },
      f => { f.rules.lastTeam = 0; },
      f => { f.rules.service = true; f.rules.landed = false; }
    ]) {
      const f = fixture(end, side, 'neutral', .6, { width: 4.1 }); f.ball.launch({ x: side * 6, y: 0, z: 0 }); change(f);
      assert.equal(ShotSelector.sidewallStatus(f.player, f.ball, f.rules, f.command, end), null, `${end}, ${side}: ${change}`);
    }
  }
});

test('a backward-outward sidewall lob takes priority over an otherwise eligible backwall boast', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const f = fixture(end, side, 'defense', .05, { depth: 9.1, height: .5 });
    f.player.y = end * 8.2; f.player.velocity = { x: 0, y: end * 4 };
    f.command.approach = BackwallBoast.capture(f.player, f.ball, end);
    assert.notEqual(BackwallBoast.power(f.player, f.ball, f.rules, f.command, end), null);
    assert.equal(new ShotSelector().choose(f.player, f.ball, f.rules, f.command, end).name, 'Sidewall boast');
  }
});
