import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Game from '../js/Game.js';
import UI from '../js/UI.js';
import Settings from '../js/Settings.js';
import RemoteController from '../js/RemoteController.js';
import PhysicsWorld from '../js/PhysicsWorld.js';

// Actual UI, input, game loop and rules; DOM/canvas/device APIs are small doubles.
function harness({ width = 390, height = 844, touch = true, fullscreenEnabled = false } = {}) {
  let callback, clock = 100;
  const observers = [], elements = new Map();
  const classList = () => {
    const values = new Set();
    return { add: value => values.add(value), contains: value => values.has(value),
      toggle(value, force = !values.has(value)) { if (force) values.add(value); else values.delete(value); } };
  };
  const makeElement = id => {
    const attributes = new Map(), captured = new Set(), properties = new Map();
    const element = Object.assign(new EventTarget(), { id, tagName: 'DIV', hidden: false, disabled: false,
      textContent: '', value: '', open: false, classList: classList(), dataset: {}, parentElement: {},
      style: { setProperty: (name, value) => properties.set(name, value) }, properties,
      setAttribute: (name, value) => attributes.set(name, value), getAttribute: name => attributes.get(name),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
      setPointerCapture: id => captured.add(id), hasPointerCapture: id => captured.has(id),
      releasePointerCapture(id) { captured.delete(id); },
      focus() { document.activeElement = this; }, blur() {},
      click() { this.dispatchEvent(new Event('click')); },
      showModal() { this.open = true; }, close() { this.open = false; this.dispatchEvent(new Event('close')); },
      querySelector() { return { textContent: '' }; }
    });
    return element;
  };
  for (const [, id] of readFileSync(new URL('../index.html', import.meta.url), 'utf8').matchAll(/\bid="([^"]+)"/g)) elements.set(id, makeElement(id));
  const modes = ['arcade', 'match'].map(value => Object.assign(makeElement(value), { value }));
  const menuClose = makeElement('close-menu'), guideClose = makeElement('close-guide');
  globalThis.document = Object.assign(new EventTarget(), { body: { classList: classList() }, fullscreenEnabled,
    getElementById: id => elements.get(id), querySelector: query => query === '[data-close="menu"]' ? menuClose : guideClose,
    querySelectorAll: query => query === '[id]' ? [...elements.values()] : modes });
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 1, matchMedia: () => ({ matches: touch }) });
  globalThis.getComputedStyle = () => ({ paddingTop: '0px', paddingBottom: '0px', paddingLeft: '0px', paddingRight: '0px' });
  globalThis.Image = class { complete = false; };
  globalThis.ResizeObserver = class { constructor(callback) { observers.push(callback); } observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = next => { callback = next; return 1; }; globalThis.cancelAnimationFrame = () => {};
  const gradient = { addColorStop() {} }, context = new Proxy({ createLinearGradient: () => gradient, createRadialGradient: () => gradient }, { get: (target, key) => target[key] ?? (() => {}) });
  const canvas = elements.get('court'); Object.assign(canvas, { clientWidth: width, clientHeight: height, getContext: () => context });
  const settings = new Settings(null), game = new Game(canvas, settings); new UI(game, settings);
  return { game, settings, get: id => elements.get(id),
    resize(w, h, coarse = touch) { canvas.clientWidth = w; canvas.clientHeight = h; touch = coarse; for (const observer of observers) observer(); },
    advance(seconds) { for (let i = 0; i < Math.ceil(seconds * 30); i++) { clock += 1000 / 30; callback(clock); } },
    pointer(id, type, pointerId, x = 50, y = 50) {
      const event = new Event(type, { cancelable: true });
      Object.defineProperties(event, { pointerId: { value: pointerId }, clientX: { value: x }, clientY: { value: y } });
      elements.get(id).dispatchEvent(event);
    }
  };
}

test('starting on a phone enters fullscreen and the match control can exit it', () => {
  for (const touch of [true, false]) {
    const { game, get } = harness({ touch, fullscreenEnabled: true });
    const shell = get('game-shell');
    const setFullscreen = element => {
      document.fullscreenElement = element;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    shell.requestFullscreen = async () => setFullscreen(shell);
    document.exitFullscreen = async () => setFullscreen(null);
    try {
      get('play-button').click();
      assert.equal(game.phase, 'serve');
      assert.equal(document.fullscreenElement, touch ? shell : undefined);
      if (touch) {
        assert.equal(get('phone-fullscreen').hidden, false);
        assert.equal(get('phone-fullscreen').getAttribute('aria-label'), 'Exit fullscreen');
        get('restart-button').click();
        assert.equal(document.fullscreenElement, shell);
        get('phone-fullscreen').click();
        assert.equal(document.fullscreenElement, null);
        assert.equal(get('phone-fullscreen').getAttribute('aria-label'), 'Enter fullscreen');
      }
    } finally { game.dispose(); }
  }
});

test('F toggles fullscreen without intercepting text entry, browser shortcuts, or key repeat', async () => {
  const { game, get } = harness({ width: 1100, height: 800, touch: false, fullscreenEnabled: true });
  const shell = get('game-shell');
  const setFullscreen = element => {
    document.fullscreenElement = element;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  shell.requestFullscreen = async () => setFullscreen(shell);
  document.exitFullscreen = async () => setFullscreen(null);
  const pressF = (options = {}, target = get('court')) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'f', code: 'KeyF', ...options });
    Object.defineProperty(event, 'target', { value: target });
    return !window.dispatchEvent(event);
  };
  try {
    get('play-button').click();
    assert.equal(pressF(), true);
    assert.equal(document.fullscreenElement, shell);
    assert.equal(get('fullscreen-button').title, 'Exit fullscreen (F)');
    assert.equal(pressF({ repeat: true }), false);
    assert.equal(pressF({ ctrlKey: true }), false);
    assert.equal(pressF({ metaKey: true }), false);
    assert.equal(document.fullscreenElement, shell);
    assert.equal(pressF({ key: 'F', shiftKey: true }), true);
    assert.equal(document.fullscreenElement, null);
    await Promise.resolve();
    assert.equal(document.activeElement, get('court'));

    get('menu-button').click();
    const field = get('menu-player-name');
    field.tagName = 'INPUT';
    field.closest = selector => selector.includes('input') ? field : null;
    field.focus();
    assert.equal(pressF({}, field), false);
    assert.equal(document.fullscreenElement, null);
    assert.equal(document.activeElement, field);
  } finally { game.dispose(); }
});

test('touches outside the painted stick use its center and stay captured by the move panel', () => {
  const { game, get, pointer } = harness();
  const area = get('touch-move');
  area.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 200 });
  try {
    get('play-button').click();
    pointer('touch-move', 'pointerdown', 1, 50, 180);
    assert.equal(area.hasPointerCapture(1), true);
    assert.deepEqual(game.input.poll(0).aim, { x: 0, y: -1 });
    pointer('touch-move', 'pointermove', 1, 160, 50);
    assert.deepEqual(game.input.poll(0).aim, { x: 1, y: 0 });
    pointer('touch-move', 'pointerup', 1);
    assert.equal(area.hasPointerCapture(1), false);
    assert.deepEqual(game.input.poll(0).aim, { x: 0, y: 0 });
  } finally { game.dispose(); }
});

test('the game menu edits the player name while paused and clears it back to Pip', () => {
  const { game, get } = harness();
  try {
    get('play-button').click();
    get('phone-menu').click();
    assert.equal(game.paused, true);
    const field = get('menu-player-name');
    field.focus();
    field.value = 'Marée ';
    field.dispatchEvent(new Event('input'));
    assert.equal(field.value, 'Marée ', 'Updating the name must leave spaces in the field while typing.');
    field.value += 'Bleue';
    field.dispatchEvent(new Event('input'));
    assert.equal(get('roster-0').textContent, 'Marée Bleue (you) + Coral');
    assert.match(get('guide-player-name').textContent, /^Marée Bleue,/);
    get('resume-button').click();
    assert.equal(game.paused, false);
    assert.equal(get('hint-main').textContent, 'Marée Bleue, your serve.');
    get('phone-menu').click();
    field.value = '';
    field.dispatchEvent(new Event('input'));
    assert.equal(get('roster-0').textContent, 'Pip (you) + Coral');
  } finally { game.dispose(); }
});

test('difficulty changes the live ball speed while touch movement keeps its normal speed', () => {
  const results = [];
  for (const [difficulty, speed] of [['easy', 1], ['medium', 1.1], ['hard', 1.2], ['extreme', 1.3]]) {
    const { game, settings, get, advance, pointer } = harness();
    get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
    assert.equal(game.phase, 'rally');
    for (const player of game.players.slice(1)) game.setController(player.id, new RemoteController());
    get('phone-menu').click();
    get('menu-difficulty').value = difficulty; get('menu-difficulty').dispatchEvent(new Event('change'));
    assert.equal(game.ball.speed, speed);
    assert.ok(get('difficulty-description').textContent.includes(`${speed.toFixed(2)}× ball speed`));
    get('resume-button').click();
    game.ball.place(0, -4, 2); game.ball.launch({ x: 0, y: 2, z: 0 });
    const player = game.players[0], start = player.x;
    pointer('touch-move', 'pointerdown', 2, 82, 50);
    advance(.1);
    results.push({ ball: game.ball.y, player: player.x - start, time: game.time });
    // Apply a new speed to the ball already in flight, then restore the original.
    settings.set('difficulty', 'easy'); assert.equal(game.ball.speed, 1);
    game.dispose();
  }
  assert.ok(results.slice(1).every((result, index) => results[index].ball < result.ball));
  assert.ok(results[0].player > 0);
  for (const result of results) { assert.equal(result.player, results[0].player); assert.equal(result.time, results[0].time); }
});

test('phone UI serves and aims through real touch bindings, shows charge and cancels on pause', () => {
  const { game, get, advance, pointer } = harness();
  assert.ok(get('game-shell').classList.contains('phone-portrait'));
  assert.match(get('guide-space').textContent, /Hold HIT/);
  get('play-button').click(); assert.equal(get('touch-hit-label').textContent, 'SERVE');
  assert.equal(get('touch-controls').hidden, false); assert.equal(get('touch-hit').disabled, false);
  pointer('touch-hit', 'pointerdown', 1); advance(.15);
  assert.ok(parseFloat(get('touch-hit').properties.get('--shot-charge')) > 0);
  pointer('touch-hit', 'pointerup', 1); advance(.1); assert.equal(get('touch-hit').disabled, true);
  advance(.8); assert.equal(game.phase, 'rally'); assert.equal(get('touch-hit').disabled, false);
  game.ball.stop(); game.players[0].place(0, -5);
  pointer('touch-move', 'pointerdown', 2, 82, 50); advance(.2);
  const x = game.players[0].x; assert.ok(x > .2);
  pointer('touch-hit', 'pointerdown', 3); advance(.3);
  assert.equal(game.players[0].x, x); assert.equal(get('touch-stick-label').textContent, 'AIM');
  pointer('touch-move', 'pointermove', 2, 50, 18); advance(.1);
  assert.equal(get('touch-hit-intent').textContent, 'VOLLEY');
  get('phone-menu').click();
  assert.equal(game.paused, true); assert.equal(game.input.touchActive, false); assert.equal(game.input.charge, 0);
  pointer('touch-hit', 'pointerup', 3); get('resume-button').click(); advance(.1);
  assert.equal(game.players[0].pending, null); assert.equal(game.input.preparing, false);
  game.dispose();
});

test('one joystick touch steers through serve, a missed swing, and the next point', () => {
  for (const autoServe of [false, true]) {
    const { game, get, advance, pointer } = harness();
    const player = game.players[0], area = get('touch-move'), hit = get('touch-hit');
    try {
      game.start('arcade');
      pointer('touch-move', 'pointerdown', 1, 50, 50);
      pointer('touch-move', 'pointermove', 1, 9, 50);
      pointer('touch-hit', 'pointerdown', 2);
      advance(autoServe ? 1.15 : .15);
      if (!autoServe) { pointer('touch-hit', 'pointerup', 2); advance(.1); }
      assert.equal(hit.disabled, true);
      assert.ok(area.hasPointerCapture(1), 'The serve toss must keep the joystick captured.');
      assert.equal(hit.hasPointerCapture(2), false);
      if (autoServe) pointer('touch-hit', 'pointerup', 2);
      pointer('touch-move', 'pointermove', 1, 91, 50);
      advance(.65);
      assert.equal(game.phase, 'rally');
      assert.ok(player.velocity.x > 4);

      game.ball.place(0, 5, 2);
      pointer('touch-hit', 'pointerdown', 3); advance(.1);
      assert.equal(player.speed, 0);
      pointer('touch-hit', 'pointerup', 3);
      pointer('touch-move', 'pointermove', 1, 9, 50);
      advance(.3);
      assert.equal(player.pending, null);
      assert.ok(player.velocity.x < -4);

      // The sixth completed point also changes ends. The next server is AI.
      for (let point = 0; point < 5; point++) game.score.award(0);
      pointer('touch-hit', 'pointerdown', 4); advance(.1);
      game.rules.netTouch(game.players[2]); advance(.1);
      assert.equal(game.phase, 'point');
      assert.equal(hit.hasPointerCapture(4), false);
      assert.equal(game.input.charge, 0);
      pointer('touch-hit', 'pointerup', 4);
      advance(Game.POINT_BREAK);
      assert.equal(game.phase, 'serve');
      assert.equal(hit.disabled, true);
      assert.equal(game.viewSign, -1);
      assert.ok(area.hasPointerCapture(1));
      pointer('touch-move', 'pointermove', 1, 91, 50);
      advance(2);
      assert.equal(game.phase, 'rally');
      assert.ok(player.velocity.x * game.viewSign > 4);
      pointer('touch-move', 'pointerup', 1); advance(.1);
      assert.equal(player.speed, 0);
    } finally { game.dispose(); }
  }
});

test('touch HIT previews overhead and lob names while the incoming ball is still out of reach', () => {
  for (const end of [-1, 1]) for (const [charge, x, y, expected] of [
    [.1, 82, 18, 'VÍBORA'], [.3, 82, 18, 'RULO'], [.6, 82, 18, 'SMASH'],
    [.6, 50, 50, 'BANDEJA'], [.6, 50, 82, 'LOB']
  ]) {
    const { game, get, advance, pointer } = harness();
    try {
      get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
      game.ball.stop();
      if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
      for (const other of game.players.slice(1)) game.setController(other.id, new RemoteController());
      game.players[0].place(0, end * 5); advance(.05);
      game.rules.beginServe({ id: 0, team: 0 }, 2.5, 2); game.rules.floor(-2, -end * 5);
      game.rules.hit({ id: 2, team: 1 }, { y: -end * 5 }, 'Lob');
      game.ball.place(.72, end * 2, 3); game.ball.launch({ x: 0, y: 0, z: 1.8 });
      pointer('touch-hit', 'pointerdown', 3); pointer('touch-move', 'pointerdown', 2, x, y); advance(charge);
      assert.equal(get('touch-hit-intent').textContent, expected);
      assert.equal(get('shot-charge-status').dataset.ready, 'false');
      assert.match(get('touch-hit').getAttribute('aria-label'), new RegExp(expected));
    } finally { game.dispose(); }
  }
});

test('a quick backward touch chase previews and hits a backwall boast at either end while stopping immediately', () => {
  for (const end of [-1, 1]) {
    const { game, get, advance, pointer } = harness();
    get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
    assert.equal(game.phase, 'rally'); game.ball.stop();
    if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
    const player = game.players[0];
    for (const other of game.players) if (other !== player) {
      game.setController(other.id, new RemoteController()); other.place(3, game.score.end(other.team) * 5);
    }
    player.place(0, end * 7.5); advance(.05);
    pointer('touch-move', 'pointerdown', 2, 50, 82); advance(.25);
    assert.ok(player.velocity.y * end > 3);
    const before = { x: player.x, y: player.y };
    game.rules.beginServe({ id: 2, team: 1 }, -.5, 0); game.rules.floor(.5, end * 6);
    game.ball.place(.5, player.y + end * .8, .5); game.ball.launch({ x: 0, y: end * 3, z: 1 });
    game.ball.advance(game.ball.position, game.ball.velocity, .3);
    pointer('touch-hit', 'pointerdown', 3); advance(.08);
    assert.equal(get('touch-hit-intent').textContent, 'GLASS RETURN');
    assert.equal(player.speed, 0); assert.deepEqual({ x: player.x, y: player.y }, before);
    pointer('touch-hit', 'pointerup', 3); advance(.04);
    assert.equal(game.lastShot.name, 'Contrapared'); assert.equal(game.lastShot.afterGlass, false);
    pointer('touch-move', 'pointerup', 2); game.dispose();
  }
});

test('touch outward aiming previews and releases all three sidewall trajectories at either end', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const [type, trajectory, stickY] of [
    ['attack', 'Flat', 26], ['neutral', 'Neutral', 50], ['defense', 'Lob', 74]
  ]) {
    const { game, get, advance, pointer } = harness();
    try {
      get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
      assert.equal(game.phase, 'rally'); game.ball.stop();
      if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
      const player = game.players[0]; player.place(side * 4, end * 8);
      game.setController(1, new RemoteController()); game.players[1].place(-side * 3, end * 5); advance(.05);
      pointer('touch-hit', 'pointerdown', 3);
      pointer('touch-move', 'pointerdown', 2, 50 + side * game.viewSign * (type === 'neutral' ? 32 : 24), stickY); advance(.6);
      game.rules.beginServe({ id: 2, team: 1 }, -side * 2, 0); game.rules.floor(side * 2, end * 5);
      game.ball.place(side * 4.7, player.y, 1.1); game.ball.launch({ x: 0, y: 0, z: 0 });
      game.ball.advance(game.ball.position, game.ball.velocity, .3); advance(.04);
      assert.equal(get('touch-hit-intent').textContent, 'SIDE GLASS');
      assert.ok(get('shot-charge-status').getAttribute('aria-valuetext').includes(trajectory));
      assert.equal(player.speed, 0);
      pointer('touch-hit', 'pointerup', 3); advance(.04);
      assert.equal(game.lastShot.name, 'Sidewall boast'); assert.equal(game.lastShot.family, type);
      pointer('touch-move', 'pointerup', 2);
    } finally { game.dispose(); }
  }
});

test('touch releases can wait for an approaching ball instead of sending it down the sideline', () => {
  for (const end of [-1, 1]) for (const side of [-1, 1]) for (const [type, stickY] of [
    ['attack', 26], ['neutral', 50], ['defense', 74]
  ]) {
    const { game, get, advance, pointer } = harness();
    try {
      get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
      game.ball.stop(); if (end === 1) for (let i = 0; i < 6; i++) game.score.award(i % 2);
      const player = game.players[0]; player.place(side * 3.8, end * 8.2);
      game.setController(1, new RemoteController()); game.players[1].place(-side * 3, end * 5); advance(.05);
      game.rules.beginServe({ id: 2, team: 1 }, -side * 2, 0); game.rules.floor(side * 2, end * 5);
      const start = { x: side * .8, y: end * 6.4, z: 1.3 };
      game.ball.place(start.x, start.y, start.z);
      game.ball.launch(PhysicsWorld.solve(start, { x: side * 4.4, y: player.y, z: 1 }, .75));
      pointer('touch-hit', 'pointerdown', 3);
      pointer('touch-move', 'pointerdown', 2, 50 + side * game.viewSign * (type === 'neutral' ? 32 : 24), stickY); advance(.6);
      assert.ok(Math.abs(game.ball.x) < 4.4);
      assert.equal(get('touch-hit-intent').textContent, 'SIDE GLASS');
      let contact = null; game.on('hit', shot => { if (shot.playerId === 0) contact = { shot, x: game.ball.x }; });
      pointer('touch-hit', 'pointerup', 3); pointer('touch-move', 'pointerup', 2); advance(.25);
      assert.equal(contact?.shot.name, 'Sidewall boast'); assert.equal(contact.shot.family, type);
      assert.ok(Math.abs(contact.x) >= 4.4, 'The buffered shot still contacts within 60 cm.');
    } finally { game.dispose(); }
  }
});

test('rotation clears phone gestures, and desktop keeps the near view with keyboard help', () => {
  const { game, get, advance, pointer, resize } = harness();
  get('play-button').click(); pointer('touch-hit', 'pointerdown', 1); advance(.1); pointer('touch-hit', 'pointerup', 1); advance(.9);
  assert.equal(game.phase, 'rally'); game.ball.stop();
  for (let i = 0; i < 6; i++) game.score.award(i % 2);
  for (const player of game.players) player.place(player.lane * 2.35, game.score.end(player.team) * 7);
  advance(.1); assert.equal(game.viewSign, -1);
  pointer('touch-move', 'pointerdown', 2, 50, 18); pointer('touch-hit', 'pointerdown', 3); advance(.1);
  resize(844, 390); advance(.1);
  assert.ok(get('game-shell').classList.contains('phone-layout')); assert.equal(get('game-shell').classList.contains('phone-portrait'), false);
  assert.equal(game.input.touchActive, false); assert.equal(game.input.preparing, false);
  pointer('touch-hit', 'pointerup', 3); advance(.1); assert.equal(game.players[0].pending, null);
  resize(1440, 768, false); advance(.1);
  assert.equal(game.phoneLayout, false); assert.equal(game.viewSign, -1);
  assert.match(get('guide-space').textContent, /Release Space/); assert.equal(get('game-shell').classList.contains('phone-layout'), false);
  game.dispose();
});

test('desktop UI retains keyboard guidance and its existing court layout', () => {
  const { game, get } = harness({ width: 1440, height: 768, touch: false });
  assert.equal(game.phoneLayout, false); assert.equal(get('game-shell').classList.contains('phone-layout'), false);
  assert.ok(get('game-shell').classList.contains('side-rails')); assert.match(get('guide-movement').textContent, /Space stops you/);
  assert.equal(get('court-view'), undefined); game.dispose();
});

test('the phone control-area score follows Arcade and Match scoring, including games and sets', () => {
  const { game, get, advance } = harness();
  game.start('arcade'); game.score.award(0); advance(.2);
  assert.equal(get('phone-score-points').textContent, '1 : 0');
  assert.equal(get('phone-score-detail').textContent, 'ARCADE');
  game.start('match'); game.score.award(0); advance(.2);
  assert.equal(get('phone-score-points').textContent, '15 : 0');
  assert.equal(get('phone-score-detail').textContent, 'G 0–0 · S 0–0');
  for (let i = 0; i < 3; i++) game.score.award(0);
  advance(.2);
  assert.equal(get('phone-score-points').textContent, '0 : 0');
  assert.equal(get('phone-score-detail').textContent, 'G 1–0 · S 0–0');
  assert.match(get('phone-score').getAttribute('aria-label'), /Games 1 to 0/);
  game.dispose();
});

test('rally calls leave the court clear and announce the reason and scoreboard on desktop and phones', () => {
  for (const touch of [false, true]) for (const mode of ['arcade', 'match']) {
    const { game, get, advance, pointer } = harness({ width: touch ? 390 : 1440, height: touch ? 844 : 768, touch });
    game.start(mode); assert.equal(get('point-toast'), undefined);
    pointer('touch-hit', 'pointerdown', 1); advance(.15);
    pointer('touch-hit', 'pointerup', 1); advance(.85);
    assert.equal(game.phase, 'rally');
    game.rules.netTouch(game.players[2]); advance(.1);
    assert.equal(game.phase, 'point'); assert.equal(game.rallyCall.kind, 'net');
    assert.match(get('rally-status').textContent, /Player touched the net/);
    assert.equal(get('points-0').textContent, mode === 'arcade' ? '1' : '15');
    advance(2.5); assert.equal(get('rally-status').textContent, '');
    game.dispose();
  }
});

test('a game-winning point updates the scoreboard and its announcement', () => {
  const { game, get, advance, pointer } = harness();
  game.start('match');
  for (let i = 0; i < 3; i++) game.score.award(0);
  pointer('touch-hit', 'pointerdown', 1); advance(.15);
  pointer('touch-hit', 'pointerup', 1); advance(.85);
  game.rules.netTouch(game.players[2]); advance(.1);
  assert.match(get('rally-status').textContent, /Game, Reef Club/);
  assert.match(get('rally-status').textContent, /Games 1 to 0/);
  assert.equal(String(get('games-0').textContent), '1');
  game.dispose();
});

test('Escape opens the menu and leaving restores the start screen on desktop and phones', () => {
  for (const touch of [false, true]) {
    const { game, settings, get, advance } = harness({ width: touch ? 390 : 1100, height: 800, touch });
    const menu = get('menu-dialog');
    const escape = target => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape', code: 'Escape' });
      Object.defineProperty(event, 'target', { value: target });
      window.dispatchEvent(event);
    };
    try {
      escape(get('play-button'));
      assert.equal(menu.open, true);
      assert.equal(get('leave-button').hidden, true);
      get('resume-button').click();

      settings.set('playerName', 'Marée');
      settings.set('participation', touch ? 'watch' : 'play');
      get('play-button').click();
      game.score.award(0);
      if (touch) get('phone-menu').click();
      else escape(get('sound-button'));
      assert.equal(menu.open, true);
      assert.equal(game.paused, true);
      assert.equal(get('leave-button').hidden, false);

      get('leave-button').click();
      advance(.2);
      assert.equal(menu.open, false);
      assert.equal(game.phase, 'ready');
      assert.equal(game.paused, false);
      assert.equal(game.time, 0);
      assert.equal(game.input.enabled, false);
      assert.equal(game.spectating, false);
      assert.equal(get('welcome').hidden, false);
      assert.equal(get('touch-controls').hidden, true);
      assert.equal(document.activeElement, get('play-button'));
      assert.equal(game.players[0].name, 'Marée');
      assert.equal(get('welcome-participation').value, touch ? 'watch' : 'play');

      get('play-button').click();
      assert.equal(game.phase, 'serve');
      assert.equal(game.spectating, touch);
      assert.deepEqual(game.score.points, [0, 0]);
    } finally { game.dispose(); }
  }
});

test('the phone menu exposes mute and volume, while desktop sound toggling stays synchronized', () => {
  const { game, settings, get } = harness();
  get('play-button').click(); get('phone-menu').click();
  assert.equal(game.paused, true); assert.equal(get('menu-dialog').open, true);
  get('menu-sound').value = 'off'; get('menu-sound').dispatchEvent(new Event('change'));
  assert.equal(settings.get('sound'), false); assert.equal(get('sound-button').getAttribute('aria-pressed'), 'true');
  get('volume-setting').value = '80'; get('volume-setting').dispatchEvent(new Event('input'));
  assert.equal(settings.get('volume'), .8); assert.equal(settings.get('sound'), true); assert.equal(get('menu-sound').value, 'on');
  get('sound-button').click(); assert.equal(settings.get('sound'), false); assert.equal(get('menu-sound').value, 'off');
  get('resume-button').click(); assert.equal(game.paused, false); game.dispose();
});

test('one difficulty choice is shared by the welcome screen and phone and desktop menus', () => {
  for (const touch of [false, true]) {
    const { game, settings, get } = harness({ width: touch ? 390 : 1440, height: touch ? 844 : 768, touch });
    const welcome = get('welcome-difficulty'), menu = get('menu-difficulty');
    assert.equal(welcome.value, 'easy');
    for (const id of ['welcome-assistance', 'menu-assistance', 'ai-difficulty', 'ball-speed', 'body-hits']) {
      assert.equal(get(id), undefined);
    }
    welcome.value = 'hard'; welcome.dispatchEvent(new Event('change'));
    get('play-button').click(); get(touch ? 'phone-menu' : 'menu-button').click();
    const score = game.score;
    assert.equal(menu.value, 'hard'); assert.equal(game.ball.speed, 1.2);
    for (const [difficulty, assistance, swingMs, hits] of [
      ['extreme', 'Precise', 80, 'on'], ['medium', 'Balanced', 160, 'off'], ['hard', 'Balanced', 120, 'on'], ['easy', 'Balanced', 200, 'off']
    ]) {
      menu.value = difficulty; menu.dispatchEvent(new Event('change'));
      assert.equal(settings.get('difficulty'), difficulty); assert.equal(welcome.value, difficulty);
      assert.equal(game.score, score); assert.equal(game.paused, true);
      assert.match(get('rally-count').textContent, new RegExp(difficulty.toUpperCase()));
      assert.ok(get('difficulty-description').textContent.includes(`${assistance} assistance`));
      assert.ok(get('difficulty-description').textContent.includes(`Swing window ${swingMs} ms`));
      assert.ok(get('difficulty-description').textContent.includes(`Body hits ${hits}`));
      assert.match(get('guide-body-rule').textContent, hits === 'on' ? /loses the point/ : /ignored/);
    }
    get('resume-button').click(); assert.equal(game.paused, false); game.dispose();
  }
});

test('phone setup switches between four AI players and human doubles with a separate partner level', () => {
  const { game, settings, get, advance } = harness();
  const select = (id, value) => {
    const element = get(id);
    element.value = value;
    element.dispatchEvent(new Event('change'));
  };
  try {
    settings.set('playerName', 'My fish');
    settings.set('playerSide', 'left');
    select('welcome-partner-difficulty', 'hard');
    select('welcome-participation', 'watch');
    assert.equal(get('menu-partner-difficulty').value, 'hard');
    assert.equal(get('welcome-side-row').hidden, true);
    assert.equal(get('play-label').textContent, 'Watch the game');
    get('play-button').click();
    assert.ok(game.players.every(player => player.controller.kind === 'ai'));
    assert.equal(get('touch-controls').hidden, false);
    assert.equal(get('touch-move').hidden, true);
    assert.equal(get('touch-hits').hidden, true);
    assert.equal(get('phone-score-label').textContent, 'REEF · TIDE');
    assert.doesNotMatch(get('roster-0').textContent, /\(you\)|My fish/);
    advance(2);
    assert.equal(game.stats.hits, 1);
    get('phone-menu').click();
    select('menu-participation', 'play');
    select('menu-partner-difficulty', 'extreme');
    assert.equal(get('welcome-partner-difficulty').value, 'extreme');
    get('resume-button').click();
    assert.equal(game.spectating, true);
    assert.equal(game.input.enabled, false);
    get('phone-menu').click();
    get('restart-button').click();
    assert.equal(game.spectating, false);
    assert.equal(game.input.enabled, true);
    assert.equal(game.players[0].controller.kind, 'human');
    assert.equal(game.players[0].name, 'My fish');
    assert.equal(game.players[0].lane, -1);
    assert.equal(get('touch-move').hidden, false);
    assert.equal(get('touch-hits').hidden, false);
    assert.equal(settings.partnerDifficulty, 'extreme');
    assert.equal(game.ball.speed, 1);
  } finally { game.dispose(); }
});
