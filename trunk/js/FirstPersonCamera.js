import MathUtils from './MathUtils.js';

export default class FirstPersonCamera {
  static EYE_HEIGHT = 1.85;
  static NEAR = .06;
  static FAR = 75;
  static PITCH = -.11;
  static FOCAL_SCALE = .58;
  static AUTO_TURN_SPEED = 2.65;
  static TURN_ACCELERATION = 9.6;
  static TILT_SPEED = .72;
  static TILT_ACCELERATION = 2.8;
  static MIN_PITCH = -.36;
  static MAX_PITCH = .25;
  static ASSIGNMENT_GRACE = .24;
  static LOOK_AHEAD = .27;
  #end = 0;
  #yaw = 0;
  #pitch = FirstPersonCamera.PITCH;
  #yawRate = 0;
  #pitchRate = 0;
  #turnSide = 0;
  #manual = false;
  #locked = false;
  #returnShot = null;
  #partnerTime = 0;
  #setback = null;
  #focal = 1;
  #width = 1;
  #height = 1;
  eye = [0, 0, FirstPersonCamera.EYE_HEIGHT];
  right = [1, 0, 0];
  up = [0, 0, 1];
  forward = [0, 1, 0];

  reset() {
    this.#manual = false;
    this.#yaw = 0;
    this.#pitch = FirstPersonCamera.PITCH;
    this.#yawRate = 0;
    this.#pitchRate = 0;
    this.#turnSide = 0;
    this.#locked = false;
    this.#returnShot = null;
    this.#partnerTime = 0;
    this.#setback = null;
  }

  recenter() {
    if (!this.#locked) this.reset();
  }

  look(dx) {
    if (!dx || this.#locked) return;
    this.#manual = true;
    this.#yawRate = 0;
    this.#pitchRate = 0;
    this.#yaw = (this.#yaw + dx * .006) % (2 * Math.PI);
  }

  update(player, end, ball, { incoming = null, partner = null, serving = false, width, height, dt, sideRails = false }) {
    const changedEnd = this.#end !== end;
    if (changedEnd) { this.reset(); this.#end = end; }
    this.#width = width; this.#height = height;
    // Let the wider desktop court show more at the edges without enlarging the center.
    const framing = sideRails ? Math.min(width * .70, height * .90) : width * .75;
    this.#focal = MathUtils.clamp(framing, height * .57, height * .96) * FirstPersonCamera.FOCAL_SCALE;
    // Leave room to see the ball held in front of the serving fish at standing eye height.
    const setback = serving ? .65 : .22;
    this.#setback = this.#setback === null ? setback : MathUtils.damp(this.#setback, setback, 7, dt);
    this.eye = [player.x, player.y + end * this.#setback, FirstPersonCamera.EYE_HEIGHT];
    this.#locked = this.#ownsReturn(ball, incoming, dt) || serving;
    if (this.#locked) this.#manual = false;

    if (this.#locked && !serving) {
      this.#followReturn(ball, incoming?.contact, dt);
    } else if (!this.#manual) {
      this.#turnSide = 0;
      const dx = (ball.x - this.eye[0]) * -end, dy = (ball.y - this.eye[1]) * -end;
      const target = serving ? MathUtils.clamp(Math.atan2(dx, Math.max(.45, dy)), -.32, .32)
        : this.#partnerYaw(player, partner, end);
      this.#turn(this.#angleDelta(target), FirstPersonCamera.PITCH - this.#pitch, dt);
    }
    this.#updateAxes();
  }

  #updateAxes() {
    const end = this.#end;
    const yaw = this.#yaw + (end === 1 ? Math.PI : 0);
    const sine = Math.sin(yaw), cosine = Math.cos(yaw);
    const incline = Math.sin(this.#pitch), level = Math.cos(this.#pitch);
    this.right = [cosine, -sine, 0];
    this.forward = [sine * level, cosine * level, incline];
    this.up = [-sine * incline, -cosine * incline, level];
  }

  get zoom() { return [2 * this.#focal / this.#width, 2 * this.#focal / this.#height]; }
  get locked() { return this.#locked; }

  vector({ x, y }) {
    // Rotate in the court plane using the rendered heading, without the camera pitch.
    const [rightX, rightY] = this.right;
    return { x: x * rightX - y * rightY, y: x * rightY + y * rightX };
  }

  #ownsReturn(ball, incoming, dt) {
    const shot = ball.shotId ?? 0;
    if (!incoming || this.#returnShot !== shot) {
      this.#returnShot = null;
      this.#partnerTime = 0;
    }
    if (incoming?.assigned || incoming?.contact) {
      this.#returnShot = shot;
      this.#partnerTime = 0;
    } else if (incoming?.partnerAssigned) {
      this.#partnerTime += dt;
      if (this.#partnerTime >= FirstPersonCamera.ASSIGNMENT_GRACE) this.#returnShot = null;
    } else {
      this.#partnerTime = 0;
    }
    return this.#returnShot === shot;
  }

  #angleDelta(angle) {
    const delta = angle - this.#yaw;
    return Math.atan2(Math.sin(delta), Math.cos(delta));
  }

  #followReturn(ball, contact, dt) {
    const [x, y, z] = this.#relative(ball);
    const distance = Math.hypot(x, y);
    const velocity = ball.actualVelocity ?? ball.velocity;
    const nearFloor = ball.z < .75 && distance < 3.2;
    const playableBounce = nearFloor && contact && contact.time <= .55;
    if (nearFloor && !playableBounce && y * -this.#end < .15) {
      this.#turn(0, FirstPersonCamera.PITCH - this.#pitch, dt);
      return;
    }
    const aim = playableBounce ? contact : ball;
    const [aimX, aimY] = this.#relative(aim);
    const leadX = aim === ball ? (velocity?.x ?? 0) * FirstPersonCamera.LOOK_AHEAD : 0;
    const leadY = aim === ball ? (velocity?.y ?? 0) * FirstPersonCamera.LOOK_AHEAD : 0;
    const horizontal = Math.hypot(aimX + leadX, aimY + leadY);
    let yawError = horizontal > .35 ? this.#angleDelta(Math.atan2(
      (aimX + leadX) * -this.#end, (aimY + leadY) * -this.#end)) : 0;
    // Keep the direction of a rear turn when the bearing crosses the angle wrap.
    if (Math.abs(yawError) > 2.3) {
      this.#turnSide ||= Math.sign(yawError);
      if (Math.sign(yawError) !== this.#turnSide) yawError += this.#turnSide * 2 * Math.PI;
    } else {
      this.#turnSide = 0;
    }

    const [zoomX, zoomY] = this.zoom;
    const yawZone = Math.atan(.60 / zoomX), pitchZone = Math.atan(.48 / zoomY);
    // Frame the expected hitting area during a low bounce, with a shallow downward limit.
    const pitch = nearFloor
      ? Math.atan2(Math.max(.85, aim.z) - this.eye[2], Math.max(1.15, Math.hypot(aimX, aimY)))
      : Math.atan2(z, distance);
    const pitchError = this.#outsideZone(pitch - this.#pitch, nearFloor ? pitchZone * .60 : pitchZone);
    const pitchGoal = MathUtils.clamp(this.#pitch + pitchError, FirstPersonCamera.MIN_PITCH, FirstPersonCamera.MAX_PITCH);
    this.#turn(this.#outsideZone(yawError, yawZone), pitchGoal - this.#pitch, dt);
  }

  #outsideZone(error, zone) {
    return Math.sign(error) * Math.max(0, Math.abs(error) - zone);
  }

  #turn(yawError, pitchError, dt) {
    if (dt <= 0) return;
    this.#yawRate = this.#easeRate(this.#yawRate, yawError, FirstPersonCamera.AUTO_TURN_SPEED,
      FirstPersonCamera.TURN_ACCELERATION, dt);
    this.#pitchRate = this.#easeRate(this.#pitchRate, pitchError, FirstPersonCamera.TILT_SPEED,
      FirstPersonCamera.TILT_ACCELERATION, dt);
    this.#yaw += this.#yawRate * dt;
    this.#pitch = MathUtils.clamp(this.#pitch + this.#pitchRate * dt, FirstPersonCamera.MIN_PITCH, FirstPersonCamera.MAX_PITCH);
  }

  #easeRate(current, error, speed, acceleration, dt) {
    const distance = Math.abs(error);
    const target = Math.sign(error) * Math.min(speed, distance * 6, Math.sqrt(2 * acceleration * distance), distance / dt);
    const maxChange = acceleration * dt;
    return current + MathUtils.clamp(target - current, -maxChange, maxChange);
  }

  rearSide(position) {
    const [x, y] = this.#relative(position), [rightX, rightY] = this.right;
    return -rightY * x + rightX * y < -.1 ? this.#turnSide || Math.sign(rightX * x + rightY * y) || 1 : 0;
  }

  #partnerYaw(player, partner, end) {
    if (!partner) return 0;
    const across = (partner.x - player.x) * -end, ahead = (partner.y - player.y) * -end;
    const proximity = MathUtils.clamp((7 - Math.hypot(across, ahead)) / 2.5, 0, 1);
    const forward = MathUtils.clamp((ahead + .4) / .4, 0, 1);
    return Math.atan2(across, Math.max(.7, ahead)) * .36 * proximity * forward;
  }

  #relative({ x, y, z }) {
    return [x - this.eye[0], y - this.eye[1], z - this.eye[2]];
  }

  #dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  project(position) {
    const delta = this.#relative(position);
    const depth = this.#dot(delta, this.forward);
    const horizontal = this.#dot(delta, this.right), vertical = this.#dot(delta, this.up);
    const scale = this.#focal / Math.max(depth, FirstPersonCamera.NEAR);
    return { x: this.#width / 2 + horizontal * scale, y: this.#height / 2 - vertical * scale,
      dx: horizontal, dy: -vertical, depth, scale };
  }

  pan(position) {
    const delta = this.#relative(position), distance = Math.hypot(...delta);
    return this.#dot(delta, this.right) / Math.max(1, distance) * 5;
  }
}
