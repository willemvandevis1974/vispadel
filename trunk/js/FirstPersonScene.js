import Court from './Court.js';
import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import WorldGeometry from './WorldGeometry.js';

const LINES = [.82, .97, .87, 1];
const FRAME = [.21, .53, .54, 1];
const FENCE = [.25, .48, .47, 1];
const CONTACT = [1, .57, .33, .77];
const LANDING = [.83, .97, .53, .88];
const FISH_EYE_HEIGHT = 1.22;
const FISH_COLORS = { coral: [1, .72, .29, 1], finn: [.39, .87, .92, 1], pearl: [.79, .64, .99, 1] };

export default class FirstPersonScene {
  #court;
  opaque = new WorldGeometry();
  glass = new WorldGeometry();

  constructor(court) {
    this.#court = court;
    this.#floor();
    this.#enclosure();
    this.#net();
  }

  #floor() {
    const shape = this.opaque, random = MathUtils.seeded(845);
    const { HALF_WIDTH: w, HALF_LENGTH: l, SERVICE_LINE: service } = Court;
    shape.ground(-55, -55, 55, 55, -.13, [.23, .42, .39, 1]);
    for (let x = -w; x < w; x++) for (let y = -l; y < l; y++) {
      const shade = random() * .025 + .014 * Math.sin(x * 1.2 + y * .72);
      shape.ground(x, y, x + 1, y + 1, 0, [.12 + shade, .47 + shade, .46 + shade, 1]);
    }
    for (const x of [-w, w]) shape.ground(x - .026, -l, x + .026, l, .007, LINES);
    for (const y of [-l, -service, service, l]) shape.ground(-w, y - .025, w, y + .025, .007, LINES);
    shape.ground(-.026, -service, .026, service, .007, LINES);
    for (let i = 0; i < 95; i++) {
      const x = (random() - .5) * 70, y = (random() - .5) * 70;
      if (Math.abs(x) < w + .8 && Math.abs(y) < l + .8) continue;
      const height = .25 + random() * 1.2;
      const color = [.13 + random() * .14, .33 + random() * .08, .31, 1];
      shape.ellipsoid([x, y, height * .13], [height, height * .78, height * .34], color, 0, 5);
      if (i % 3) continue;
      for (let blade = -1; blade <= 1; blade++) {
        shape.triangle([x - .08, y, 0], [x + .08, y + .1, 0], [x + blade * .33, y + .13, height * 1.45],
          [.24, .48, .36, 1]);
      }
    }
  }

  #enclosure() {
    const { HALF_WIDTH: w, HALF_LENGTH: l } = Court;
    for (const sign of [-1, 1]) {
      for (let x = -w; x < w; x += 2.5) this.#panel('y', sign * l, x, x + 2.5);
      const breaks = [-l, -8, -6, -3, 0, 3, 6, 8, l];
      for (let i = 1; i < breaks.length; i++) this.#panel('x', sign * w, breaks[i - 1], breaks[i]);
    }
  }

  #panel(axis, boundary, start, end) {
    const shape = this.opaque;
    const point = (along, z) => axis === 'x' ? [boundary, along, z] : [along, boundary, z];
    const { material, height } = this.#court.wallAt(axis, (start + end) / 2, 0);
    const meshBottom = material === 'glass' ? 3 : 0;
    if (meshBottom) {
      this.glass.quad(point(start, 0), point(end, 0), point(end, meshBottom), point(start, meshBottom), [.24, .69, .69, .12]);
      shape.beam(point(start, meshBottom), point(end, meshBottom), .037, FRAME);
    }
    for (const along of [start, end]) shape.beam(point(along, 0), point(along, height), .061, FRAME);
    shape.beam(point(start, height), point(end, height), .062, FRAME);
    shape.beam(point(start, .022), point(end, .022), .048, FRAME);
    for (let along = start + .20; along < end; along += .20)
      shape.beam(point(along, meshBottom), point(along, height), .012, FENCE);
    for (let z = meshBottom + .20; z < height; z += .20)
      shape.beam(point(start, z), point(end, z), .012, FENCE);
  }

  #net() {
    const shape = this.opaque, w = Court.HALF_WIDTH, height = x => this.#court.netHeight(x);
    const cords = [.23, .43, .40, 1];
    for (let x = -w + .14; x < w; x += .14) shape.beam([x, 0, .04], [x, 0, height(x)], .011, cords);
    for (let z = .10; z < .88; z += .10) shape.beam([-w, 0, z], [w, 0, z], .011, cords);
    for (const x of [-w, w]) {
      shape.beam([x, 0, height(x)], [0, 0, height(0)], .043, LINES);
      shape.beam([x, 0, 0], [x, 0, 1.02], .085, FRAME);
    }
  }

  frame(game, camera, rackets) {
    const opaque = new WorldGeometry(), overlay = new WorldGeometry();
    const { ball, rallyCall: call, landing } = game;
    for (const player of game.players.slice(1)) this.#fish(opaque, overlay, player, ball, rackets.pose(player, game.time), call);
    const visibility = game.pointBallOpacity ?? 1;
    if (visibility > 0) this.#ball(opaque, overlay, ball, camera, visibility);
    if (game.phase === 'rally' && ball.active && landing) this.#landing(overlay, landing, game);
    const serve = game.servePreview;
    if (serve?.server === 0 && game.players[0].controller.kind !== 'ai') this.#serve(overlay, serve, camera);
    if (call) this.#call(overlay, call);
    return { opaque, overlay };
  }

  #fish(shape, overlay, player, ball, contact, call) {
    const { x, y } = player, yaw = Math.atan2(ball.y - y, ball.x - x);
    const sine = Math.sin(yaw), cosine = Math.cos(yaw);
    const bob = Math.sin(player.animation * 2) * Math.min(.055, player.speed * .022);
    const at = (front, side, height) => [x + front * cosine - side * sine, y + front * sine + side * cosine, height + bob];
    const tint = FISH_COLORS[player.sprite];
    const belly = [tint[0] * .64, tint[1] * .68, tint[2] * .76, 1];
    const body = call?.playerId === player.id ? [1, .61, .36, 1] : tint;
    const dark = [.037, .15, .16, 1];
    shape.ellipsoid(at(.04, 0, .94), [.40, .245, .58], body, yaw, 12);
    shape.ellipsoid(at(.26, 0, .85), [.20, .204, .34], body, yaw);
    shape.ellipsoid(at(-.16, 0, .31), [.18, .24, .28], belly, yaw);
    shape.triangle(at(-.51, 0, .12), at(-.26, -.28, .54), at(-.26, .28, .54), tint);
    shape.triangle(at(-.36, 0, 1.48), at(-.05, 0, 1.58), at(-.22, 0, 1.23), belly);
    for (const side of [-1, 1]) {
      shape.ellipsoid(at(.22, side * .17, FISH_EYE_HEIGHT), [.145, .105, .17], LINES, yaw);
      shape.ellipsoid(at(.34, side * .205, FISH_EYE_HEIGHT), [.055, .061, .082], dark, yaw);
      shape.triangle(at(.08, side * .21, .91), at(-.12, side * .45, .68), at(-.20, side * .22, .82), belly);
    }
    const hand = at(.11, -.30, .82);
    const rest = at(.22 + player.swing * .39, -.54, 1.15 + player.swing * .43);
    const paddle = contact ? rest.map((coordinate, i) => MathUtils.lerp(coordinate,
      [contact.position.x, contact.position.y, contact.position.z][i], contact.weight)) : rest;
    shape.beam(hand, paddle, .066, dark);
    shape.ellipsoid(paddle, [.067, .20, .255], dark, yaw, 10);
    shape.ellipsoid(paddle, [.073, .16, .21], tint, yaw, 10);
    overlay.ring(x, y, .023, .34, .095, [.023, .14, .17, .36]);
  }

  #ball(opaque, overlay, ball, camera, visibility) {
    const { scale } = camera.project(ball);
    const radius = Math.max(Court.BALL_RADIUS, Math.min(.25, 4.65 / scale));
    const mesh = visibility === 1 ? opaque : overlay;
    mesh.ellipsoid([ball.x, ball.y, ball.z], [radius, radius, radius], [1, .99, .56, visibility], 0, 12);
    const shadow = MathUtils.clamp(ball.z * .065 + .10, .10, .33);
    overlay.ring(ball.x, ball.y, .025, shadow, shadow, [.025, .13, .15, .36 * visibility]);
  }

  #landing(shape, target, game) {
    const emphasized = ['easy', 'medium'].includes(game.settings.get('difficulty'));
    const radius = emphasized ? .44 : .38, age = game.ball.age;
    shape.ring(target.x, target.y, .035, radius, .055, LANDING);
    const duration = emphasized ? .54 : .45;
    if (target.pulse && age < duration) {
      const progress = age / duration;
      shape.ring(target.x, target.y, .036, radius + .6 * progress, .035, [...LANDING.slice(0, 3), .73 * (1 - progress)]);
    }
  }

  #serve(shape, { start, flightTime, velocity, contact, overpower }, camera) {
    const color = overpower > 0 ? CONTACT : LANDING;
    for (let i = 4; i <= 24; i++) {
      const point = PhysicsWorld.trajectory(start, velocity, flightTime * i / 24).position;
      const radius = Math.min(.035, 2.1 / camera.project(point).scale);
      shape.ellipsoid([point.x, point.y, point.z], [radius, radius, radius], color, 0, 6);
    }
    if (contact.z <= .1) shape.ring(contact.x, contact.y, .034, .34, .044, color);
    else shape.ellipsoid([contact.x, contact.y, contact.z], [.075, .075, .075], color);
  }

  #call(shape, call) {
    const { kind, position, first, age, remaining } = call;
    if (!position || remaining <= 0) return;
    const strength = Math.min(1, remaining / .45);
    const color = [...CONTACT.slice(0, 3), CONTACT[3] * strength];
    const { x, y, z } = position;
    if (kind === 'net') {
      shape.beam([-5, 0, this.#court.netHeight(-5)], [0, 0, this.#court.netHeight(0)], .064, color);
      shape.beam([0, 0, this.#court.netHeight(0)], [5, 0, this.#court.netHeight(5)], .064, color);
    } else if (call.axis) {
      const at = (offset, height) => call.axis === 'x' ? [x * .999, y + offset, height] : [x + offset, y * .999, height];
      const { height } = this.#court.wallAt(call.axis, y, z);
      const edge = call.axis === 'x' ? Court.HALF_LENGTH : Court.HALF_WIDTH;
      const along = call.axis === 'x' ? y : x;
      const left = Math.max(-edge - along, -.65), right = Math.min(edge - along, .65);
      const low = MathUtils.clamp(z - .55, 0, height - .65), high = Math.min(height, low + 1.1);
      shape.quad(at(left, low), at(right, low), at(right, high), at(left, high), [...color.slice(0, 3), .23 * strength]);
    } else if (kind === 'service-box') {
      shape.ground(0, 0, call.side * Court.HALF_WIDTH, call.end * Court.SERVICE_LINE, .019, [.42, .89, .78, .2 * strength]);
    }
    if (first) shape.ring(first.x, first.y, .03, .44, .053, [.9, .98, .73, strength]);
    if (z <= .12 || kind === 'double-bounce') shape.ring(x, y, .031, .53 + .22 * Math.exp(-age * 5), .068, color);
    else shape.ellipsoid([x, y, z], [.105, .105, .105], color, 0, 8);
  }
}
