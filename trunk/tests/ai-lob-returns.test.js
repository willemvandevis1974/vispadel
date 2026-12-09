import test from 'node:test';
import assert from 'node:assert/strict';
import AIController from '../js/AIController.js';
import Court from '../js/Court.js';
import MathUtils from '../js/MathUtils.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import harness from './helpers/game-harness.js';

const physics = new PhysicsWorld(new Court());
const seeds = [91, 159, 231, 357, 489, 631, 791, 1131];

function startRally(game, key, advance) {
  game.start();
  key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
  assert.equal(game.phase, 'rally');
  game.ball.stop();
}

function playLob({ difficulty, seed, short = false, receivingDepth = 3, end = 1, playVolley = false }) {
  const { game, settings, advance, key } = harness();
  try {
    settings.set('difficulty', difficulty);
    startRally(game, key, advance);
    if (game.score.end(1) !== end) {
      for (let point = 0; point < 6; point++) game.score.award(point % 2);
      advance(.05);
    }
    assert.equal(game.score.end(1), end);
    const [human, partner, first, second] = game.players;
    const x = end * 2;
    game.rules.beginServe(human, -x, first.id);
    assert.equal(game.rules.floor(x, end * 4), null);
    assert.equal(game.rules.hit(first, { y: end * 4 }), null);
    human.place(x - Math.sign(x) * .72, -end * 6);
    partner.place(-x, -end * 6);
    game.setController(first.id, new AIController(seed + 13));
    game.setController(second.id, new AIController(seed));
    const back = end * game.viewSign > 0 ? 'ArrowDown' : 'ArrowUp';
    const forward = back === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown';
    if (!short) {
      key('keydown', back); key('keydown', 'Space'); advance(.75);
    }
    first.place(-end * first.lane * 2.7, end * receivingDepth);
    second.place(-end * second.lane * 2.7, end * receivingDepth);
    const start = { x, y: -end * 6, z: .9 };
    let flight, reply, call, volleyTarget, netAttack;
    const predict = towards => physics.predict(game.ball, towards, 3.5);
    game.on('hit', shot => {
      if (shot.playerId === human.id && !flight) {
        assert.equal(shot.name, 'Lob');
        flight = predict(end);
      } else if (shot.playerId >= 2 && flight && !reply) {
        const path = predict(-end);
        const netTime = path.find(point => point.y * end < 0)?.time;
        volleyTarget = path.find(point => point.bounces === 0 && Math.abs(point.y - human.y) < .35 &&
          point.z >= .6 && point.z <= 2.8 && Math.abs(point.x - human.x) < 1.1 + 4.4 * point.time);
        reply = { name: shot.name, afterGlass: shot.afterGlass, depth: Math.abs(game.ball.y), height: shot.contactHeight, netTime,
          volley: Boolean(volleyTarget), advancedTo: human.y * -end };
      } else if (reply && shot.playerId < 2 && !netAttack && game.ball.y * -end < 3.4) {
        netAttack = { playerId: shot.playerId, name: shot.name };
      }
    });
    game.on('point', result => { call ??= result.reason; });
    game.ball.place(start.x, start.y, start.z);
    if (short) {
      assert.equal(game.rules.hit(human, game.ball, 'Lob'), null);
      game.ball.launch(PhysicsWorld.solve(start, { x, y: end * 4, z: Court.BALL_RADIUS }, 2.45), -.5);
      flight = predict(end);
    } else {
      game.ball.launch({ x: 0, y: 0, z: 0 });
      game.ball.advance(game.ball.position, game.ball.velocity, .2);
      key('keyup', 'Space'); advance(.05); key('keyup', back);
    }
    const bounce = flight?.find(point => point.bounces === 1);
    assert.ok(bounce && !bounce.wallBeforeLanding);
    key('keydown', forward);
    for (let tick = 0; tick < 100 && !call && !reply; tick++) {
      if (human.y * -end < 2.65) key('keyup', forward);
      advance(.05);
    }
    if (playVolley && volleyTarget) {
      const returnId = game.ball.shotId;
      key('keyup', forward);
      const direction = (volleyTarget.x - human.x) * game.viewSign > 0 ? 'ArrowRight' : 'ArrowLeft';
      key('keydown', direction);
      while (game.ball.shotId === returnId && game.ball.age < volleyTarget.time - .2 &&
        Math.abs(volleyTarget.x - human.x) > .3 && !call) advance(.05);
      key('keyup', direction);
      while (game.ball.shotId === returnId && game.ball.age < volleyTarget.time - .13 && !call) advance(.05);
      if (game.ball.shotId === returnId && !call) {
        key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.18);
      }
    }
    return { bounce: bounce.y * end, reply, call, netAttack };
  } finally {
    game.dispose();
  }
}

test('active opponents usually defend a good keyboard lob, with room to take the net', () => {
  const keyboardVolleys = new Set();
  for (const end of [-1, 1]) for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
    const cases = seeds.map(seed => playLob({ difficulty, seed, end, playVolley: true }));
    const diagnostic = JSON.stringify({ end, difficulty, cases });
    const replies = cases.map(result => result.reply).filter(Boolean);
    assert.ok(cases.every(result => result.bounce >= 8.8 && result.bounce < 9.7), diagnostic);
    assert.ok(replies.filter(reply => reply.afterGlass).length >= 6, diagnostic);
    assert.ok(replies.filter(reply => reply.volley).length >= 3, diagnostic);
    assert.ok(replies.filter(reply => reply.advancedTo < 3.2 &&
      (reply.netTime >= .75 || (reply.netTime >= .6 && reply.volley))).length >= 6, diagnostic);
    assert.ok(replies.every(reply => !['Smash', 'Víbora'].includes(reply.name)), diagnostic);
    assert.ok(cases.some(result => ['Volley', 'Bandeja', 'Smash'].includes(result.netAttack?.name)), diagnostic);
    if (cases.some(result => result.netAttack?.playerId === 0 &&
      ['Volley', 'Bandeja'].includes(result.netAttack.name))) keyboardVolleys.add(end);
  }
  assert.equal(keyboardVolleys.size, 2, 'The keyboard player can advance and volley from both ends.');
});

test('active opponents at all levels regularly mix controlled bajadas into keyboard lob replies', () => {
  const variedSeeds = Array.from({ length: 16 }, (_, index) => Math.imul(index + 1, 7919) & 65535);
  for (const end of [-1, 1]) for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
    const cases = variedSeeds.map(seed => playLob({ difficulty, seed, end, receivingDepth: 7 }));
    const replies = cases.map(result => result.reply).filter(Boolean);
    const attacking = replies.filter(reply => reply.name === 'Bajada');
    const diagnostic = JSON.stringify({ end, difficulty, cases });
    assert.ok(attacking.every(reply => reply.afterGlass && reply.depth <= 9.18 && reply.height >= 1.9), diagnostic);
    assert.ok(attacking.filter(reply => reply.netTime >= .6 && reply.volley).length >= 3, diagnostic);
    assert.ok(new Set(replies.map(reply => reply.name)).size >= 3, diagnostic);
  }
});

test('Extreme watch rallies still feature bajadas when a lob comes clear of the glass', t => {
  t.mock.method(Math, 'random', MathUtils.seeded(23));
  const { game, settings, advance } = harness();
  try {
    settings.set('participation', 'watch');
    settings.set('difficulty', 'extreme');
    const bajadas = [];
    let incomingStroke;
    game.on('hit', shot => {
      if (shot.name === 'Bajada' && incomingStroke === 'Lob') {
        bajadas.push({ afterGlass: shot.afterGlass, depth: Math.abs(game.ball.y), height: shot.contactHeight });
      }
      incomingStroke = shot.name;
    });
    game.start();
    for (let block = 0; block < 12 && game.phase !== 'finished'; block++) advance(20);
    assert.ok(bajadas.some(shot => shot.afterGlass && shot.depth >= 6 && shot.depth <= 9.18 && shot.height >= 1.9),
      JSON.stringify({ bajadas, stats: game.stats }));
  } finally {
    game.dispose();
  }
});

test('a set defender can attack a high rebound with room, but plays the tight contact defensively', () => {
  const repliesAt = depth => seeds.map(seed => {
    const { game, key, advance } = harness();
    try {
      startRally(game, key, advance);
      const [human, , receiver] = game.players;
      assert.equal(game.score.end(receiver.team), 1);
      game.setController(receiver.id, new AIController(seed));
      const start = { x: -2, y: -6, z: .9 };
      game.rules.beginServe(human, 2, receiver.id);
      assert.equal(game.rules.floor(-2, 4), null);
      assert.equal(game.rules.hit(receiver, { y: 4 }), null);
      assert.equal(game.rules.hit(human, start, 'Lob'), null);
      game.ball.place(start.x, start.y, start.z);
      game.ball.launch(PhysicsWorld.solve(start, { x: start.x, y: 9.3, z: Court.BALL_RADIUS }, 2.65), -.5);
      for (let tick = 0; tick < 480 && game.ball.active; tick++) {
        if (game.rules.wallRebound && game.ball.y <= depth) break;
        physics.step(game.ball, game.rules, 1 / 120);
      }
      assert.ok(game.ball.active && game.rules.wallRebound && game.ball.z >= 2.05);
      receiver.place(start.x - .72, game.ball.y);
      let reply;
      game.on('hit', shot => {
        const netTime = physics.predict(game.ball, -1).find(point => point.y < 0)?.time;
        reply ??= { ...shot, netTime };
      });
      advance(.05);
      assert.equal(reply?.playerId, receiver.id);
      assert.equal(reply.afterGlass, true);
      return reply;
    } finally {
      game.dispose();
    }
  });
  const tight = repliesAt(9.24);
  const open = repliesAt(8.22);
  assert.ok(tight.every(reply => reply.name === 'Lob' || reply.name === 'Bandeja'), JSON.stringify(tight));
  assert.ok(open.some(reply => reply.name === 'Bajada' && reply.netTime < .7) &&
    open.some(reply => reply.name === 'Bajada' && reply.netTime >= .8) &&
    open.some(reply => reply.name !== 'Bajada'), JSON.stringify(open));
});

test('clean short lobs still give active opponents a chance to smash', () => {
  for (const end of [-1, 1]) for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
    const cases = seeds.map(seed => playLob({ difficulty, seed, end, short: true }));
    const smashes = cases.filter(result => result.reply?.name === 'Smash' && result.reply.netTime < .4);
    assert.ok(smashes.length >= 5 && smashes.length < cases.length, JSON.stringify({ end, difficulty, cases }));
  }
});
