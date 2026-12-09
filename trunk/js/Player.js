import MathUtils from './MathUtils.js';
import ShotSelector from './ShotSelector.js';
import AIProfile from './AIProfile.js';

export default class Player {
  static MAX_SPEED = 4.4;
  static MOVE_RESPONSE = 12;

  #id;
  #team;
  #name;
  #sprite;
  #lane;
  #controller;
  #x = 0; #y = 0;
  #vx = 0; #vy = 0;
  #directMovement = false;
  #animation = 0;
  #swing = 0;
  #pending = null;
  #cooldown = 0;
  #lastAim = { x: 0, y: 0 };
  constructor({ id, team, name, sprite, lane, controller }) {
    this.#id = id; this.#team = team; this.#name = name; this.#sprite = sprite; this.#lane = lane; this.#controller = controller;
  }
  get id() { return this.#id; } get team() { return this.#team; } get name() { return this.#name; }
  get sprite() { return this.#sprite; } get lane() { return this.#lane; }
  get x() { return this.#x; } get y() { return this.#y; }
  get speed() { return Math.hypot(this.#vx, this.#vy); }
  get velocity() { return { x: this.#vx, y: this.#vy }; }
  get animation() { return this.#animation; } get swing() { return this.#swing; }
  get controller() { return this.#controller; }
  get pending() { return this.#pending ? { ...this.#pending, aim: { ...this.#pending.aim } } : null; }
  get aim() { return { ...this.#lastAim }; }
  setName(name) {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('A fish needs a name.');
    this.#name = name;
  }
  setLane(lane) {
    if (lane !== -1 && lane !== 1) throw new RangeError('A playing lane must be left (-1) or right (1).');
    this.#lane = lane;
  }
  adjustServePosition(x, y, dt) {
    const nextX = MathUtils.damp(this.#x, x, 12, dt);
    this.#vx = (nextX - this.#x) / dt; this.#vy = 0;
    this.#x = nextX; this.#y = y;
    this.#animation += dt * (2 + this.speed * 2.5);
  }
  setController(controller, { disposePrevious = true } = {}) {
    if (disposePrevious) this.#controller.dispose();
    this.#controller = controller; this.#pending = null; this.#directMovement = false;
  }
  place(x, y) { this.#x = x; this.#y = y; this.#vx = 0; this.#vy = 0; this.#pending = null; this.#cooldown = 0; this.#directMovement = false; this.#controller.reset(); }
  update(context, dt, assistance, swingBuffer) {
    const command = this.#controller.sample(context, dt);
    this.#cooldown = Math.max(0, this.#cooldown - dt);
    this.#swing = Math.max(0, this.#swing - dt * 3.5);
    if (this.#pending) { this.#pending.life -= dt; this.#pending.age += dt; if (this.#pending.life < 0) this.#pending = null; }
    this.#lastAim = command.aim;
    if (command.shot && this.#cooldown === 0) {
      this.#pending = { ...command.shot, aim: { ...(command.shot.aim ?? command.aim) }, planted: Boolean(command.planted), age: 0,
        life: swingBuffer ?? ShotSelector.ASSISTANCE[assistance].swingBuffer };
      this.beginRacketSwing();
    }
    if (context.phase !== 'rally') return;
    if (command.planted || this.#pending?.planted) {
      this.#vx = 0; this.#vy = 0;
      return;
    }
    const moving = Math.hypot(command.move.x, command.move.y) > 0.05;
    // A neutral command on stick release also stops immediately.
    const direct = command.directMovement || (this.#directMovement && !moving);
    this.#directMovement = Boolean(command.directMovement);
    const maxSpeed = this.#controller.kind === 'ai' ? AIProfile.forDifficulty(context.difficulty).maxSpeed : Player.MAX_SPEED;
    const vx = command.move.x * maxSpeed, vy = command.move.y * maxSpeed;
    const response = moving ? Player.MOVE_RESPONSE : 18;
    this.#vx = direct ? vx : MathUtils.damp(this.#vx, vx, response, dt);
    this.#vy = direct ? vy : MathUtils.damp(this.#vy, vy, response, dt);
    this.#x = MathUtils.clamp(this.#x + this.#vx * dt, -4.66, 4.66);
    this.#y = MathUtils.clamp((this.#y + this.#vy * dt) * context.end, 0.38, 9.65) * context.end;
    this.#animation += dt * (2 + this.speed * 2.5);
  }
  beginRacketSwing(planted) {
    this.#swing = 1;
    if (planted) { this.#vx = 0; this.#vy = 0; }
  }
  consumeShot() { const pending = this.pending; this.#pending = null; this.#cooldown = 0.3; return pending; }
  cancelShot() { this.#pending = null; }
  snapshot() { return { id: this.#id, team: this.#team, lane: this.#lane, x: this.#x, y: this.#y, controller: this.#controller.kind }; }
}
