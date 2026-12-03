import test from 'node:test';
import assert from 'node:assert/strict';
import harness from './helpers/game-harness.js';
import AIController from '../js/AIController.js';
import GamepadController from '../js/GamepadController.js';
import RemoteController from '../js/RemoteController.js';

function incomingShot(options, type = 'defense', charge = .55) {
  const strokes = { pulse: [], landing: [], wake: [] };
  let circle;
  const session = harness({ ...options, canvasMethods: {
    setTransform() { for (const list of Object.values(strokes)) list.length = 0; },
    arc(x, y, radius) { circle = { x, y, radius }; },
    stroke() {
      if (this.strokeStyle === '#e0f192') strokes.pulse.push({ ...circle, width: this.lineWidth });
      if (['#e0f19299', '#e0f192cc'].includes(this.strokeStyle))
        strokes.landing.push({ ...circle, width: this.lineWidth });
      if (String(this.strokeStyle).startsWith('rgba(195,240,235,')) strokes.wake.push(circle);
    }
  } });
  const { game, advance, key, settings } = session;
  settings.set('difficulty', options.difficulty ?? 'medium');
  game.start();
  key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
  assert.equal(game.phase, 'rally');
  const teams = options.receivingTeam === 1 ? [1, 0] : [0, 1];
  const [[receiver, partner], [hitter, opponent]] = teams.map(team =>
    game.players.filter(player => player.team === team));
  if (options.end !== game.score.end(receiver.team)) for (let i = 0; i < 6; i++) game.score.award(i % 2);
  for (const player of [partner, hitter, opponent]) game.setController(player.id, new RemoteController());
  if (options.receivingTeam === 1) game.setController(partner.id, new GamepadController());
  const end = game.score.end(receiver.team);
  receiver.place(2, end);
  hitter.place(-.72, -end * 6);
  game.rules.beginServe(receiver, 2.5, hitter.id);
  game.rules.floor(-2, -end * 5);
  game.ball.place(0, -end * 6, 1);
  game.ball.launch({ x: 0, y: 0, z: 0 });
  game.ball.advance(game.ball.position, game.ball.velocity, .2);
  hitter.controller.submit({ sequence: 1, aim: { x: 0, y: type === 'defense' ? -end : end },
    shot: { type, charge } });
  return { ...session, strokes };
}

test('a deep lob shows an expanding landing pulse from the contact frame', () => {
  for (const options of [{ end: -1 }, { end: 1, width: 390, height: 844, touch: true, difficulty: 'hard' },
    { end: -1, receivingTeam: 1 }]) {
    const { game, advance, strokes } = incomingShot(options);
    try {
      let contact;
      game.on('hit', shot => { contact = { shot, landing: game.landing }; });
      advance(.05);
      assert.equal(contact.shot.name, 'Lob');
      assert.equal(contact.landing.pulse, true);
      assert.ok(contact.landing.y * options.end >= 5.5);
      assert.equal(strokes.pulse.length, 1);
      assert.equal(strokes.landing.length, 1);
      const radius = strokes.pulse[0].radius;
      advance(.1);
      assert.ok(strokes.pulse[0].radius > radius);
      assert.ok(game.ball.y * options.end < 0, 'The retreat cue is visible before the lob crosses the net.');
      advance(.5);
      assert.equal(strokes.pulse.length, 0);
      assert.equal(strokes.landing.length, 1);
    } finally { game.dispose(); }
  }
});

test('a human on the hitting team does not enable the marker for AI receivers', () => {
  const { game, advance, strokes } = incomingShot({ end: -1 });
  try {
    game.setController(0, new AIController(127));
    game.setController(1, new AIController(218));
    game.setController(3, new GamepadController());
    advance(.05);
    assert.equal(game.lastShot.name, 'Lob');
    assert.equal(game.landing, null);
    assert.equal(strokes.landing.length + strokes.pulse.length, 0);

    game.setController(1, new GamepadController(1));
    advance(.05);
    assert.equal(strokes.landing.length, 1);
    assert.equal(strokes.pulse.length, 1);
  } finally { game.dispose(); }
});

test('flat shots keep a landing ring without a pulse', () => {
  const flat = incomingShot({ end: -1 }, 'attack', .1);
  try {
    flat.advance(.05);
    assert.equal(flat.strokes.pulse.length, 0);
    assert.equal(flat.strokes.landing.length, 1);
  } finally { flat.game.dispose(); }
});

test('Easy and Medium emphasize the landing ring and Extreme hides it even in flight', () => {
  const { game, settings, advance, strokes } = incomingShot({ end: -1, difficulty: 'extreme' });
  try {
    advance(.05);
    assert.equal(game.lastShot.name, 'Lob');
    assert.equal(strokes.landing.length + strokes.pulse.length, 0);
    settings.set('difficulty', 'hard');
    advance(.05);
    assert.equal(strokes.pulse.length, 1);
    const hard = { landing: strokes.landing[0], pulse: strokes.pulse[0] };
    for (const difficulty of ['easy', 'medium']) {
      settings.set('difficulty', difficulty);
      advance(.05);
      assert.ok(strokes.landing[0].radius > hard.landing.radius);
      assert.ok(strokes.landing[0].width > hard.landing.width);
      assert.ok(strokes.pulse[0].width > hard.pulse.width);
    }
    settings.set('difficulty', 'extreme');
    advance(.05);
    assert.equal(strokes.landing.length + strokes.pulse.length, 0);
    assert.ok(strokes.wake.length > 0);
  } finally { game.dispose(); }
});
