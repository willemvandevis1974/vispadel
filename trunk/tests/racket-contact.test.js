import test from 'node:test';
import assert from 'node:assert/strict';
import Renderer from '../js/Renderer.js';
import Camera from '../js/Camera.js';
import CourtView from '../js/CourtView.js';
import Ball from '../js/Ball.js';

const multiply = (a,b) => [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],
  a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
  a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];

// Measure the face actually drawn by the production renderer, including every
// nested reflection, body rotation, shoulder offset and racket transform.
function scene({ end = -1, reversed = false, phone = false, lane = -1, receiving = false, dx = -.9, z = 1, sprite = 'coral' } = {}) {
  globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: phone }) };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.Image = class {
    complete = true;
    naturalHeight = 190;
    get naturalWidth() { return this.src.pathname.endsWith('-turn.svg') ? 1440 : 160; }
  };
  let matrix = [1,0,0,1,0,0], face, fishFacing, fish, spriteFrame;
  const stack = [], layers = [], frames = new Map();
  const gradient = () => ({ colors: [], addColorStop(_offset, color) { this.colors.push(color); } });
  const transform = (...m) => { matrix = multiply(matrix,m); };
  const ctx = new Proxy({
    setTransform(...m) { matrix = m; }, translate(x,y) { transform(1,0,0,1,x,y); },
    scale(x,y) { transform(x,0,0,y,0,0); },
    rotate(a) { transform(Math.cos(a),Math.sin(a),-Math.sin(a),Math.cos(a),0,0); },
    save() { stack.push({ matrix: [...matrix], fillStyle: ctx.fillStyle }); },
    restore() { const state = stack.pop(); matrix = state.matrix; ctx.fillStyle = state.fillStyle; },
    createLinearGradient: gradient, createRadialGradient: gradient,
    drawImage(image, sourceX, _sourceY, sourceWidth) {
      fishFacing = Math.sign(matrix[0]); fish = [...matrix]; layers.push('fish');
      spriteFrame = sourceX / sourceWidth;
      frames.set(image.src.pathname.split('/').at(-1), spriteFrame);
    },
    stroke() { if (['#fdbd83', '#b4dcd8'].includes(ctx.strokeStyle)) layers.push('fin'); },
    ellipse(x,y,rx,ry) {
      if (ctx.fillStyle?.colors?.some(color => ['#f2c98a', '#a0d1cf'].includes(color))) face = { x: matrix[0]*x+matrix[2]*y+matrix[4],
        y: matrix[1]*x+matrix[3]*y+matrix[5], rx, ry };
    }
  }, { get: (object,key) => object[key] ?? (() => {}) });
  const view = new CourtView(); view.update(reversed ? 1 : -1);
  const camera = new Camera(view), ball = new Ball();
  const renderer = new Renderer({ clientWidth: phone ? 390 : 1440, clientHeight: phone ? 844 : 900,
    getContext: () => ctx },camera,{ update() {}, drawAmbient() {}, drawWorld() {} });
  const player = { id: 1, team: Number(['finn', 'pearl'].includes(sprite)), lane, x: end*2, y: end*6, animation: .7, speed: 2,
    swing: 1, sprite, velocity: { x: 0, y: 0 }, name: 'Partner', controller: { kind: 'ai' } };
  ball.place(player.x+dx,player.y-end*.3,z);
  const game = { phase: 'rally', time: 10, playerLocatorAge: 10, ball, players: [player],
    settings: { preset: { assistance: 'balanced' } }, input: {}, score: { end: () => end },
    rules: { service: receiving, lastTeam: 1 - player.team }, servePreview: null, landing: null,
    lastShot: { playerId: 1, family: 'attack' } };
  const draw = (dt = 0) => {
    layers.length = 0;
    frames.clear();
    renderer.render(game, dt);
    return { face: { ...face }, fishFacing, fish, spriteFrame, frames: new Map(frames), layers: [...layers] };
  };
  return { renderer, camera, ball, player, game, draw, contact() {
    renderer.racketContact(player,ball.position,game.time,end,receiving);
  } };
}

test('confirmed contacts meet the drawn racket on either side, at both ends and all return heights', () => {
  for (const end of [-1,1]) for (const reversed of [false,true]) for (const phone of [false,true])
    for (const receiving of [false,true]) for (const lane of [-1,1]) for (const dx of [-1.2,.72])
      for (const z of [.2,1,2.7]) {
        const s = scene({ end,reversed,phone,receiving,lane,dx,z });
        s.contact();
        const { face } = s.draw(), ball = s.camera.project(s.ball.x,s.ball.y,s.ball.z);
        assert.ok(Math.hypot(face.x-ball.x,face.y-ball.y) < 1e-8,
          JSON.stringify({ end,reversed,phone,receiving,lane,dx,z,face,ball }));
        s.renderer.dispose();
      }
});

test('follow-through holds the contact side while the outgoing ball crosses the fish', () => {
  const s = scene({ receiving: true }); s.contact();
  const first = s.draw();
  const contact = s.ball.position;
  s.ball.place(s.player.x+3,s.player.y-1,2);
  s.game.time += .02;
  const held = s.draw();
  assert.equal(held.fishFacing,first.fishFacing);
  const projected = s.camera.project(contact.x,contact.y,contact.z);
  assert.ok(Math.hypot(held.face.x-projected.x,held.face.y-projected.y) < 1e-8);
  s.game.time += .15;
  const middle = s.draw();
  assert.ok(Math.hypot(middle.face.x-held.face.x,middle.face.y-held.face.y) > 1);
  assert.equal(middle.fishFacing,first.fishFacing);
  s.renderer.resetRackets();
  assert.notEqual(s.draw().fishFacing,first.fishFacing);
  s.renderer.dispose();
});

test('rendering preparation and contact leaves ball and player simulation state unchanged', () => {
  const s = scene();
  s.player.pending = { type: 'attack', charge: .6 };
  const before = JSON.stringify({ player: s.player, position: s.ball.position, velocity: s.ball.velocity, shotId: s.ball.shotId });
  s.draw(); s.contact();
  for (const age of [0,.02,.08,.2,.4]) { s.game.time = 10+age; s.draw(); }
  assert.equal(JSON.stringify({ player: s.player, position: s.ball.position, velocity: s.ball.velocity, shotId: s.ball.shotId }),before);
  s.renderer.dispose();
});

test('raised racket fins pass behind the head instead of covering the eye', () => {
  const s = scene({ dx: .72, z: 2.7 }); s.contact();
  const { layers } = s.draw();
  assert.ok(layers.indexOf('fin') < layers.indexOf('fish'),JSON.stringify(layers));
  s.renderer.dispose();
});

test('all four fish turn with camera-relative movement and hold their pose at racket contact', () => {
  for (const sprite of ['pip', 'coral', 'finn', 'pearl']) for (const reversed of [false, true]) for (const phone of [false, true]) {
    const s = scene({ sprite, reversed, phone, dx: .72, z: 2.7 });
    const viewSign = s.camera.viewSign;
    assert.equal(s.draw().frames.get(`${sprite}-turn.svg`), 4);
    s.player.velocity.y = -4 * viewSign;
    assert.equal(s.draw(.3).spriteFrame, 8);
    s.player.velocity.y = 4 * viewSign;
    assert.ok(s.draw(1 / 60).spriteFrame > 4, 'a movement reversal should ease the turn');
    assert.equal(s.draw(.3).spriteFrame, 0);
    s.contact();
    s.player.velocity.y = -4 * viewSign;
    const { face, spriteFrame, layers } = s.draw(1 / 60);
    const ball = s.camera.project(s.ball.x, s.ball.y, s.ball.z);
    assert.equal(spriteFrame, 0);
    assert.ok(Math.hypot(face.x - ball.x, face.y - ball.y) < 1e-8);
    assert.ok(layers.indexOf('fin') < layers.indexOf('fish'));
    s.game.time += .15;
    assert.ok(s.draw(1 / 60).face.rx < face.rx, 'the face should narrow in follow-through');
    s.renderer.dispose();
  }
});

test('fish on the same court ease their turns independently', () => {
  const s = scene({ sprite: 'pip' });
  s.player.velocity.y = -4;
  s.game.players.push({ ...s.player, id: 2, sprite: 'coral', x: -s.player.x, velocity: { x: 0, y: 4 } });
  const { frames } = s.draw(.3);
  assert.equal(frames.get('pip-turn.svg'), 8);
  assert.equal(frames.get('coral-turn.svg'), 0);
  s.renderer.dispose();
});
