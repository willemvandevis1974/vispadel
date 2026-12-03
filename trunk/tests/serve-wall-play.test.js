import test from 'node:test';
import assert from 'node:assert/strict';
import ServePlanner from '../js/ServePlanner.js';
import WallReturnPlanner from '../js/WallReturnPlanner.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import Ball from '../js/Ball.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import ShotSelector from '../js/ShotSelector.js';
import AIController from '../js/AIController.js';
import Player from '../js/Player.js';
import Settings from '../js/Settings.js';

function fixture(end) {
  const court = new Court(), score = new Scoreboard();
  if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
  return { court, score, rules: new RallyRules(court, score), ball: new Ball() };
}

function serveFlight(end, box, wide, charge, assistance = 'balanced', vertical = 0) {
  const serve = new ServePlanner(); serve.reset(box * 2.65, end, assistance);
  // A controlled wide angle leaves margin from the full-width fence-fault ray.
  serve.update(wide ? -box : box, wide ? .3 / .85 : 2); serve.setPower(charge, assistance);
  serve.setLoft(vertical);
  const { rules, ball } = fixture(end), events = [];
  const physics = new PhysicsWorld(new Court(), (type, point) => events.push({ type, ...point }));
  const start = { x: serve.stance.x - box * .3, y: end * 8.05, z: .657 };
  rules.beginServe({ id: 0, team: 0 }, serve.stance.x, 2);
  const velocity = serve.velocity(start);
  ball.place(start.x, start.y, start.z); ball.launch(velocity, -.5);
  for (let i = 0; i < 400 && !rules.result && !events.some(event => event.type === 'bounce'); i++) physics.step(ball, rules, 1 / 120);
  return { serve, rules, events, velocity, preview: serve.preview(start) };
}

test('controlled serve charge adds pace while keeping legal placement from either service box and end', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) for (const wide of [false, true]) {
    let lastSpeed = 0, lastDepth = 0;
    for (const charge of [0, .35, .7]) {
      const shot = serveFlight(end, box, wide, charge);
      assert.ok(Math.abs(shot.velocity.y) > lastSpeed); lastSpeed = Math.abs(shot.velocity.y);
      assert.equal(shot.rules.result, null); assert.equal(shot.preview.warning, null);
      const bounce = shot.events.find(event => event.type === 'bounce'); assert.ok(bounce);
      assert.ok(Math.abs(bounce.y) > lastDepth); lastDepth = Math.abs(bounce.y);
      assert.ok(new Court().isServiceBox(bounce.x, bounce.y, end, box));
    }
  }
});

test('a tap is soft and short, while a charged serve reaches the back of the service box', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) for (const wide of [false, true]) {
    const tap = serveFlight(end, box, wide, .05);
    const strong = serveFlight(end, box, wide, ServePlanner.SAFE_CHARGE.balanced);
    const shortBounce = tap.events.find(event => event.type === 'bounce');
    const deepBounce = strong.events.find(event => event.type === 'bounce');
    assert.ok(Math.abs(shortBounce.y) < 2, JSON.stringify(shortBounce));
    assert.ok(Math.abs(deepBounce.y) > 6, JSON.stringify(deepBounce));
    assert.ok(Math.abs(tap.velocity.y) < Math.abs(strong.velocity.y) * .65);
    assert.ok(Math.abs(tap.preview.contact.y - shortBounce.y) < .04);
    assert.equal(tap.rules.result, null);
  }
});

test('forward serves are flatter and faster, backward serves higher and slower, with the same controlled landing', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) for (const wide of [false, true]) {
    for (const charge of [.05, .35, .7]) {
      const flat = serveFlight(end, box, wide, charge, 'balanced', -end);
      const normal = serveFlight(end, box, wide, charge);
      const high = serveFlight(end, box, wide, charge, 'balanced', end);
      assert.ok(flat.velocity.z < normal.velocity.z && normal.velocity.z < high.velocity.z);
      assert.ok(Math.abs(flat.velocity.y) > Math.abs(normal.velocity.y) && Math.abs(normal.velocity.y) > Math.abs(high.velocity.y));
      assert.ok(flat.preview.flightTime < normal.preview.flightTime && normal.preview.flightTime < high.preview.flightTime);
      assert.equal(flat.preview.trajectoryLabel, 'Flat'); assert.equal(high.preview.trajectoryLabel, 'High');
      const normalBounce = normal.events.find(event => event.type === 'bounce');
      for (const flight of [flat, high]) {
        const bounce = flight.events.find(event => event.type === 'bounce');
        const diagnostic = JSON.stringify({ end, box, wide, charge, events: flight.events, result: flight.rules.result });
        assert.ok(bounce && new Court().isServiceBox(bounce.x, bounce.y, end, box), diagnostic);
        assert.ok(!flight.events.some(event => event.type === 'net'), diagnostic);
        assert.equal(flight.rules.result, null, diagnostic); assert.equal(flight.preview.warning, null);
        assert.ok(Math.hypot(bounce.x - normalBounce.x, bounce.y - normalBounce.y) < .06, diagnostic);
        assert.ok(Math.hypot(bounce.x - flight.preview.contact.x, bounce.y - flight.preview.contact.y) < .06);
      }
    }
  }
});

test('serve loft preserves proportional diagonal input and resets for the next serve', () => {
  for (const end of [-1, 1]) {
    const serve = new ServePlanner(); serve.reset(2.65, end); serve.setPower(.4);
    const start = { x: 2.3, y: end * 8.05, z: .657 };
    serve.setLoft(end * .4); const slight = serve.velocity(start);
    serve.setLoft(end * Math.SQRT1_2); const diagonal = serve.velocity(start);
    serve.setLoft(end); assert.ok(slight.z < diagonal.z && diagonal.z < serve.velocity(start).z);
    serve.reset(2.65, end); assert.equal(serve.loft, 0); assert.equal(serve.trajectoryLabel, 'Standard');
  }
});

test('flat and high serves still fault when overpowered at both ends and service sides', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) for (const wide of [false, true]) {
    for (const vertical of [-end, end]) {
      const flight = serveFlight(end, box, wide, 1, 'balanced', vertical);
      assert.equal(flight.rules.result?.type, 'fault', JSON.stringify({ end, box, wide, vertical, events: flight.events }));
      assert.ok(flight.preview.warning);
    }
  }
});

test('excess charge creates real long or glass-first faults and the preview identifies the first contact', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) {
    for (const [wide, charge, expected] of [[false, .76, 'Long'], [true, 1, 'Glass first'], [false, 1, 'Long']]) {
      const shot = serveFlight(end, box, wide, charge);
      assert.equal(shot.rules.result?.type, 'fault', JSON.stringify(shot.events));
      assert.equal(shot.preview.warning, expected);
      assert.ok(shot.preview.overpower > 0);
      const first = shot.events[0]; assert.equal(first.type, expected === 'Long' ? 'bounce' : 'glass');
      assert.ok(Math.hypot(first.x-shot.preview.contact.x, first.y-shot.preview.contact.y, first.z-shot.preview.contact.z) < .16);
    }
  }
});

test('assistance widens the safe power range but full overcharge can fault at every assistance level', () => {
  assert.equal(serveFlight(-1, 1, false, .7, 'precise').rules.result?.type, 'fault');
  assert.equal(serveFlight(-1, 1, false, .7, 'balanced').rules.result, null);
  for (const assistance of ['precise', 'balanced']) {
    assert.equal(serveFlight(-1, 1, false, 1, assistance).rules.result?.type, 'fault');
  }
});

test('soft wide serves bounce in the box then fault against the fence at either end and service side', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) {
    const serve = new ServePlanner(); serve.reset(box * 2.65, end);
    serve.update(-box, 2); serve.setPower(.05);
    const { court, rules, ball } = fixture(end), events = [];
    const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }));
    const start = { x: serve.stance.x - box * .3, y: end * 8.05, z: .657 };
    rules.beginServe({ id: 0, team: 0 }, serve.stance.x, 2);
    ball.place(start.x, start.y, start.z); ball.launch(serve.velocity(start), -.5);
    for (let i = 0; i < 400 && !rules.result; i++) physics.step(ball, rules, 1 / 120);
    const bounce = events.find(event => event.type === 'bounce');
    assert.ok(bounce && court.isServiceBox(bounce.x, bounce.y, end, box), JSON.stringify(events));
    assert.deepEqual(events.map(event => event.type), ['bounce', 'fence']);
    assert.deepEqual(rules.result, { type: 'fault', reason: 'Serve touched the fence' });
    assert.equal(rules.call.kind, 'wall');
    assert.equal(rules.call.axis, 'x');
    assert.equal(Math.abs(rules.call.position.x), Court.HALF_WIDTH);
    assert.ok(Math.abs(rules.call.position.y) < 6);
  }
});

test('overpowered T serves land outside the box and count as a service fault', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) {
    const shot = serveFlight(end, box, false, .76);
    const bounce = shot.events.find(event => event.type === 'bounce');
    assert.ok(bounce && Math.abs(bounce.y) > Court.SERVICE_LINE + Court.BALL_RADIUS);
    assert.deepEqual(shot.rules.result, { type: 'fault', reason: 'Serve outside the diagonal box' });
    assert.equal(shot.rules.call.kind, 'service-box');
    assert.equal(shot.rules.call.side, -box);
    assert.equal(shot.rules.call.end, -end);
    assert.equal(shot.rules.call.position.y, bounce.y);
    assert.equal(shot.preview.warning, 'Long');
  }
});

test('serve aim is signed, persistent, and visibly changes stance inside the correct service box', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) {
    const serve = new ServePlanner(); serve.reset(box * 2.65, end);
    const original = serve.stance.x;
    serve.update(-box, 1); assert.equal(serve.placement, 1); assert.equal(serve.label, 'Wide');
    assert.ok(Math.abs(serve.stance.x - original) > .9); assert.ok(serve.stance.x * box > 0);
    assert.ok(Math.abs(serve.stance.y) > Court.SERVICE_LINE);
    serve.update(0, 1); assert.equal(serve.placement, 1);
    serve.update(box, 2); assert.equal(serve.placement, 0); assert.equal(serve.label, 'Middle (T)');
    assert.ok(new Court().isServiceBox(serve.target.x, serve.target.y, end, serve.stance.x));
  }
});

test('charged wide serves bounce legally then hit glass, while T serves land near the centre at either end', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) for (const wide of [false, true]) {
    const serve = new ServePlanner(); serve.reset(box * 2.65, end);
    serve.update(wide ? -box : box, wide ? .3 / .85 : 2);
    serve.setPower(ServePlanner.SAFE_CHARGE.balanced);
    const { rules, ball } = fixture(end), events = [];
    const physics = new PhysicsWorld(new Court(), (type, point) => events.push({ type, ...point }));
    const start = { x: serve.stance.x - box * .3, y: end * 8.05, z: .657 };
    rules.beginServe({ id: 0, team: 0 }, serve.stance.x, 2);
    ball.place(start.x, start.y, start.z); ball.launch(serve.velocity(start), -.5);
    for (let i = 0; i < 400 && !rules.result; i++) physics.step(ball, rules, 1 / 120);
    const landing = events.find(event => event.type === 'bounce');
    assert.ok(landing); assert.ok(new Court().isServiceBox(landing.x, landing.y, end, serve.stance.x));
    assert.ok(!events.some(event => event.type === 'net' || event.type === 'fence'));
    if (wide) assert.ok(events.some(event => event.type === 'glass'));
    else assert.ok(Math.abs(landing.x) < .9);
  }
});

test('back + side glass and side + back glass keep one floor bounce and permit a return', () => {
  for (const contacts of [[[2, -10], [5, -8]], [[5, -8], [2, -10]]]) {
    const { rules } = fixture(-1);
    rules.beginServe({ id: 2, team: 1 }, -2.5, 0); rules.floor(2, -5);
    for (const [x, y] of contacts) assert.equal(rules.wall(x, y, 'glass'), null);
    assert.equal(rules.glassContacts, 2); assert.equal(rules.bounces, 1);
    assert.equal(rules.hit({ id: 0, team: 0 }, { y: -8 }), null);
    assert.equal(rules.glassContacts, 0);
  }
});

test('a physical corner rebound touches both glass walls without counting a second floor bounce', () => {
  const { rules, ball } = fixture(-1), contacts = [];
  rules.beginServe({ id: 0, team: 0 }, 2.5, 2); rules.floor(-2, 5);
  ball.place(-4.9, 9.8, 1.4); ball.launch({ x: -8, y: 8, z: 1 });
  const physics = new PhysicsWorld(new Court(), (type, point) => { if (type === 'glass') contacts.push(point); });
  for (let i = 0; i < 15; i++) physics.step(ball, rules, 1 / 120);
  assert.equal(contacts.length, 2); assert.equal(rules.bounces, 1); assert.equal(rules.result, null);
  assert.equal(rules.hit({ id: 2, team: 1 }, ball), null);
});

test('powered own-glass defenses clear the net and land in the opponents’ court', () => {
  for (const end of [-1, 1]) for (const y of [6.2, 8.5, 9.4]) for (const z of [.25, 1.1, 2.4]) {
    const { rules, ball } = fixture(end), events = [];
    rules.beginServe({ id: 1, team: 1 }, -2.5, 0); rules.floor(2, end * 5);
    rules.hit({ id: 0, team: 0 }, { y: end * y });
    const start = { x: 1.3, y: end * y, z };
    const shot = new WallReturnPlanner().plan(start, end, .9, -.4);
    ball.place(start.x, start.y, z); ball.launch(shot.velocity);
    const physics = new PhysicsWorld(new Court(), (type, point) => events.push({ type, ...point }));
    for (let i = 0; i < 500 && !events.some(event => event.type === 'bounce') && !rules.result; i++) physics.step(ball, rules, 1 / 120);
    const landing = events.find(event => event.type === 'bounce');
    const diagnostic = JSON.stringify({ start, shot, events, result: rules.result });
    assert.ok(events.some(event => event.type === 'glass'), diagnostic);
    assert.ok(!events.some(event => event.type === 'net' || event.type === 'fence'), diagnostic);
    assert.ok(landing && landing.y * end < 0 && Math.abs(landing.y) < 10, diagnostic);
    assert.equal(rules.result, null, diagnostic);
  }
});

test('strong backward defense near the back glass remains a lob without a chase tap', () => {
  const selector = new ShotSelector(), ball = new Ball(); ball.place(.5, -8.5, 2.2);
  const player = { x: 0, y: -8.5, speed: 0 }, rules = { bounces: 1, wallRebound: false };
  const tap = selector.choose(player, ball, rules, { type: 'defense', charge: .1, aim: { x: 0, y: -1 } }, -1);
  const power = selector.choose(player, ball, rules, { type: 'defense', charge: .9, aim: { x: 0, y: -1 } }, -1);
  assert.notEqual(tap.name, 'Contrapared'); assert.equal(power.name, 'Lob');
  assert.ok(power.velocity.y > 0);
});

test('AI players chase and recover within their assigned lane at both ends', () => {
  for (const end of [-1, 1]) for (const lane of [-1, 1]) {
    const player = new Player({ id: 1, team: 0, lane, name: 'Test', sprite: 'coral', controller: new AIController(71) });
    player.place(Court.laneCenter(lane, end), end * 6);
    const sign = -end * lane;
    for (let i = 0; i < 600; i++) {
      const context = { player, end, phase: 'rally', ball: { active: true, x: -sign * 4, y: end * 7, z: 1, age: 1 },
        rules: { lastTeam: 1, service: false }, chaser: 1, intercept: { x: -sign * 4, y: end * 7 } };
      player.update(context, 1 / 120, 'balanced');
      assert.ok(player.x * sign > 0, JSON.stringify(player.snapshot()));
    }
  }
});

test('playing-side preference persists and rejects invalid values', () => {
  let saved;
  const storage = { getItem: () => JSON.stringify({ playerSide: 'left' }), setItem: (_key, value) => saved = JSON.parse(value) };
  const settings = new Settings(storage); assert.equal(settings.get('playerSide'), 'left');
  settings.set('playerSide', 'right'); assert.equal(saved.playerSide, 'right');
  settings.set('playerSide', 'centre'); assert.equal(settings.get('playerSide'), 'right');
});
