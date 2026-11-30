import test from 'node:test';
import assert from 'node:assert/strict';
import BodyCollider from '../js/BodyCollider.js';
import AIController from '../js/AIController.js';
import Player from '../js/Player.js';
import Ball from '../js/Ball.js';

test('a direct torso hit still counts, but fin and tail edges do not', () => {
  const collider = new BodyCollider(), player = { x: 2, y: -6 };
  assert.equal(collider.touches(player, { x: 2.1, y: -6, z: .9 }), true);
  assert.equal(collider.touches(player, { x: 2.21, y: -6, z: .9 }), false);
  assert.equal(collider.touches(player, { x: 2, y: -6, z: .2 }), false);
  assert.equal(collider.touches(player, { x: 2, y: -6, z: 1.5 }), false);
});

test('the body narrows near the top and bottom instead of acting as a cylinder', () => {
  const collider = new BodyCollider(), player = { x: -2, y: 5 };
  assert.equal(collider.touches(player, { x: -1.84, y: 5, z: .9 }), true);
  assert.equal(collider.touches(player, { x: -1.84, y: 5, z: .45 }), false);
  assert.equal(collider.touches(player, { x: -1.84, y: 5, z: 1.35 }), false);
  assert.equal(collider.touches(player, { x: -2, y: 5, z: 1.3 }), true);
});

test('AI lines up its racket beside the intercept rather than driving its body onto it', () => {
  const player = new Player({ id: 1, team: 0, lane: 1, name: 'Coral', sprite: 'coral', controller: new AIController(71) });
  player.place(2, -5);
  const ball = new Ball(); ball.place(2, -6, 2.9); ball.launch({ x: 0, y: -3, z: -1 });
  ball.advance(ball.position, ball.velocity, .4); // This checks footwork after reading the incoming shot.
  for (let i = 0; i < 180; i++) player.update({ player, ball, end: -1, phase: 'rally',
    rules: { lastTeam: 1, service: false }, chaser: 1, intercept: { x: 2, y: -6 } }, 1 / 120, 'balanced');
  assert.ok(player.x > 2.6 && player.x < 2.85, JSON.stringify(player.snapshot()));
});

test('a non-hitting AI sidesteps a low incoming ball while staying in its lane', () => {
  const player = new Player({ id: 1, team: 0, lane: 1, name: 'Coral', sprite: 'coral', controller: new AIController(71) });
  player.place(2.35, -5);
  const ball = new Ball(); ball.place(2.35, -3.5, 1.2); ball.launch({ x: 0, y: -5, z: 0 });
  ball.advance(ball.position, ball.velocity, .4);
  const command = player.controller.sample({ player, ball, end: -1, phase: 'rally',
    rules: { lastTeam: 1, service: false }, chaser: 0 }, 1 / 120);
  assert.ok(Math.abs(command.move.x) > .8); assert.equal(command.move.y, 0);
  assert.equal(command.shot, null);
});
