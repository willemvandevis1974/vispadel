import test from 'node:test';
import assert from 'node:assert/strict';
import Renderer from '../js/Renderer.js';
import Camera from '../js/Camera.js';
import Ball from '../js/Ball.js';
import CourtView from '../js/CourtView.js';

function scene(localY, ballY, x = 0, receiving = null) {
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.Image = class { complete = true; naturalWidth = 1440; naturalHeight = 190; };
  const calls = [], stack = [];
  let facing = 1, actor = null;
  const gradient = () => ({ colors: [], addColorStop(_offset, color) { this.colors.push(color); } });
  const ctx = new Proxy({
    createLinearGradient: gradient, createRadialGradient: gradient,
    save() { stack.push(facing); }, restore() { facing = stack.pop() ?? 1; },
    scale(x) { facing *= Math.sign(x); },
    drawImage(image) {
      actor = image.src.pathname.split('/').at(-1).replace(/-turn\.svg$/, '.svg');
      calls.push(actor, `${actor}-facing:${facing}`);
    },
    fillText(text) { calls.push(`text:${text}`); },
    fill() {
      if (ctx.fillStyle === '#073f4980') calls.push('net-mesh');
      if (ctx.fillStyle?.colors?.includes('#ffffe9')) calls.push('ball');
    },
    stroke() {
      if (ctx.strokeStyle === '#e2eed7') calls.push('net-tape');
      if (['#fdbd83', '#b4dcd8'].includes(ctx.strokeStyle)) calls.push(`${actor}-racket:${facing}`);
    }
  }, { get: (object, key) => object[key] ?? (() => {}) });
  const canvas = { clientWidth: 1440, clientHeight: 768, getContext: () => ctx };
  const particles = { update() {}, drawAmbient() {}, drawWorld() {} };
  const view=new CourtView();view.update(receiving?.keepNear,receiving?.end??-1);
  const renderer = new Renderer(canvas, new Camera(view), particles), ball = new Ball();
  ball.place(receiving?.ballX ?? x, ballY, receiving?.ballZ ?? .3);
  const player = (id, y, sprite) => ({ id, x, y, sprite, name: sprite, team: id,
    lane: id === 0 ? receiving?.lane ?? 1 : 1,
    animation: 0, speed: 0, velocity: { x: 0, y: 0 }, swing: 0, controller: { kind: id === 0 ? 'human' : 'ai' } });
  renderer.render({ phase: receiving?.phase ?? 'rally', time: 10, playerLocatorAge: 10, ball, players: [player(0, localY, 'pip'), player(1, -localY, 'coral')],
    settings: { preset: { assistance: 'precise' } }, input: receiving?.aim ? { preparing: true, preview: () => receiving.aim } : {},
    score: { end: team => (team === 0 ? 1 : -1) * (receiving?.end ?? -1) },
    rules: receiving ? { service: receiving.service ?? true, lastTeam: 1, receiver: 0 } : null,
    servePreview: null, landing: null }, 1 / 60);
  renderer.dispose();
  return calls;
}

test('the reversed view keeps near-side fish in front of the net and forehand receivers facing inward',()=>{
  const calls=scene(.38,-6,0,{end:1,keepNear:true,service:false});
  assert.ok(calls.indexOf('coral.svg')<calls.indexOf('net-mesh'));
  assert.ok(calls.indexOf('pip.svg')>calls.lastIndexOf('net-tape'));
  const receiver=scene(7.95,-8,-2.35,{end:1,keepNear:true,lane:1,ballX:4});
  assert.ok(receiver.includes('pip.svg-facing:1'));assert.ok(receiver.includes('pip.svg-racket:1'));
});

test('aim labels show the expected stroke before contact and render above fish and net', () => {
  for (const end of [-1, 1]) for (const keepNear of [false, true]) {
    for (const [type, charge, stroke] of [['attack', .1, 'VÍBORA'], ['attack', .3, 'RULO'], ['attack', .6, 'SMASH'],
      ['neutral', .6, 'BANDEJA'], ['defense', .6, 'LOB']]) {
      const aim = { type, charge, aim: { x: Math.SQRT1_2, y: (type === 'defense' ? end : -end) * Math.SQRT1_2 } };
      const calls = scene(end * 5, end * 2, 0, { end, keepNear, service: false, ballZ: 2.3, aim });
      const label = calls.indexOf(`text:${type.toUpperCase()} · ${stroke}`);
      assert.ok(label >= 0, JSON.stringify(calls));
      assert.ok(label > calls.lastIndexOf('net-tape') && label > calls.indexOf('pip.svg'), JSON.stringify(calls));
    }
  }
});

test('players close to the net are covered by its mesh on the far side and cover its tape on the near side', () => {
  for (const localY of [-.38, .38]) for (const x of [-4, 0, 4]) {
    const calls = scene(localY, -6, x), mesh = calls.indexOf('net-mesh'), tape = calls.lastIndexOf('net-tape');
    const local = calls.indexOf('pip.svg'), opponent = calls.indexOf('coral.svg');
    const diagnostic = JSON.stringify({ localY, x, calls });
    assert.ok(local >= 0 && opponent >= 0, diagnostic);
    assert.ok(mesh >= 0 && tape > mesh, diagnostic);
    assert.ok((localY > 0 ? local : opponent) < mesh, diagnostic);
    assert.ok((localY < 0 ? local : opponent) > tape, diagnostic);
  }
});

test('a low ball crossing the net switches between being behind the mesh and in front of the tape', () => {
  for (const y of [-.05, .05]) {
    const calls = scene(.38, y), ball = calls.indexOf('ball');
    assert.ok(ball >= 0, JSON.stringify(calls));
    if (y > 0) assert.ok(ball < calls.indexOf('net-mesh'), JSON.stringify(calls));
    else assert.ok(ball > calls.lastIndexOf('net-tape'), JSON.stringify(calls));
  }
});

test('forehand-side receivers keep an open forehand toward the net at both ends throughout a serve', () => {
  for (const end of [-1, 1]) for (const phase of ['serve', 'rally']) for (const ballX of [-4, 4]) {
    const calls = scene(end * 7.95, -end * 8, -end * 2.35, { end, phase, ballX, lane: 1 });
    assert.ok(calls.includes(`pip.svg-facing:${-end}`), JSON.stringify({ end, phase, ballX, calls }));
    assert.ok(calls.includes(`pip.svg-racket:${-end}`), JSON.stringify(calls));
  }
});

test('backhand receivers still reach across the body and ordinary rally facing still follows the ball', () => {
  for (const end of [-1, 1]) for (const ballX of [-4, 4]) {
    const x = end * 2.35, facing = ballX > x ? 1 : -1;
    const backhand = scene(end * 7.95, -end * 8, x, { end, ballX, lane: -1 });
    assert.ok(backhand.includes(`pip.svg-facing:${facing}`));
    assert.ok(backhand.includes(`pip.svg-racket:${-facing}`));
    const rally = scene(end * 5, -end * 3, x, { end, ballX, lane: 1, service: false });
    assert.ok(rally.includes(`pip.svg-facing:${facing}`));
  }
});
