import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import Court from './Court.js';

/** Serve placement, loft and power; excessive charge adds pace without correcting the landing. */
export default class ServePlanner {
  static FLIGHT_TIME = 1.45;
  static FAST_FLIGHT_TIME = 1.20;
  static FLAT_FLIGHT_FACTOR = .88;
  static HIGH_FLIGHT_FACTOR = 1.28;
  static SHORT_DEPTH = 1.5;
  static DEEP_DEPTH = 6.15;
  static MAX_OVERHIT_SPEED = 0.45;
  static MAX_OVERHIT_LIFT = 1.15;
  static SAFE_CHARGE = Object.freeze({ precise: 0.62, balanced: 0.72, relaxed: 0.82 });
  #placement = 0.5;
  #end = -1;
  #boxSign = 1;
  #charge = 0;
  #loft = 0;
  #safeCharge = ServePlanner.SAFE_CHARGE.balanced;
  #court = new Court();
  reset(serverX, end, assistance = 'balanced') {
    this.#placement = 0.5;
    this.#boxSign = Math.sign(serverX);
    this.#end = end;
    this.#loft = 0;
    this.setPower(0, assistance);
  }
  get placement() { return this.#placement; }
  get charge() { return this.#charge; }
  get loft() { return this.#loft; }
  get trajectoryLabel() { return this.#loft > .1 ? 'High' : this.#loft < -.1 ? 'Flat' : 'Standard'; }
  get #controlledPower() { return Math.min(this.#charge / this.#safeCharge, 1); }
  get overpower() { return Math.max(0, (this.#charge - this.#safeCharge) / (1 - this.#safeCharge)); }
  get targetSign() { return -this.#boxSign; }
  get label() { return this.#placement > 0.68 ? 'Wide' : this.#placement < 0.32 ? 'Middle (T)' : 'Between glass and T'; }
  get stance() { return { x: this.#boxSign * (1.6 + this.#placement * 2.0), y: this.#end * 8.4 }; }
  get target() {
    const power = this.#controlledPower;
    const depth = MathUtils.lerp(ServePlanner.SHORT_DEPTH, ServePlanner.DEEP_DEPTH, power);
    // Keep the chosen width at every power: a short wide serve can reach the fence.
    return { x: this.targetSign * (0.45 + this.#placement * 3.9), y: -this.#end * depth, z: 0.034 };
  }
  update(horizontal, dt) {
    this.#placement = MathUtils.clamp(this.#placement + horizontal * this.targetSign * dt * 0.85, 0, 1);
  }
  setPower(charge, assistance = 'balanced') {
    this.#charge = MathUtils.clamp(Number(charge) || 0, 0, 1);
    this.#safeCharge = ServePlanner.SAFE_CHARGE[assistance] ?? ServePlanner.SAFE_CHARGE.balanced;
  }
  setLoft(vertical) {
    // Away from the net lifts the serve; toward the net produces a flatter drive.
    this.#loft = MathUtils.clamp((Number(vertical) || 0) * this.#end, -1, 1);
  }
  velocity(start) {
    const controlled = this.#controlledPower;
    const factor = this.#loft >= 0 ? MathUtils.lerp(1, ServePlanner.HIGH_FLIGHT_FACTOR, this.#loft) :
      MathUtils.lerp(1, ServePlanner.FLAT_FLIGHT_FACTOR, -this.#loft);
    const flight = MathUtils.lerp(ServePlanner.FLIGHT_TIME, ServePlanner.FAST_FLIGHT_TIME, controlled) * factor;
    const velocity = PhysicsWorld.solve(start, this.target, flight);
    const extraPace = 1 + this.overpower * ServePlanner.MAX_OVERHIT_SPEED;
    return { x: velocity.x * extraPace, y: velocity.y * extraPace,
      z: velocity.z + this.overpower * ServePlanner.MAX_OVERHIT_LIFT };
  }
  preview(start) {
    const contactStart = { ...start, z: 0.657 }, velocity = this.velocity(contactStart);
    let low = 0, high = 4;
    for (let i = 0; i < 26; i++) {
      const middle = (low + high) / 2;
      if (PhysicsWorld.trajectory(contactStart, velocity, middle).position.z > Court.BALL_RADIUS) low = middle;
      else high = middle;
    }
    let flightTime = high;
    const landing = PhysicsWorld.trajectory(contactStart, velocity, flightTime).position;
    let contact = landing;
    let warning = this.#court.isServiceBox(landing.x, landing.y, this.#end, this.#boxSign) ? null : 'Long';
    // Clip the preview at the first surface actually reached, including a glass-first fault.
    for (const axis of ['x', 'y']) {
      const limit = (axis === 'x' ? Court.HALF_WIDTH : Court.HALF_LENGTH) - Court.BALL_RADIUS;
      const wall = Math.sign(velocity[axis]) * limit;
      const ratio = 1 - PhysicsWorld.DRAG * (wall - contactStart[axis]) / velocity[axis];
      const time = ratio > 0 && ratio < 1 ? -Math.log(ratio) / PhysicsWorld.DRAG : Infinity;
      if (time < flightTime) {
        flightTime = time; contact = PhysicsWorld.trajectory(contactStart, velocity, time).position;
        const surface = this.#court.wallAt(axis, contact.y, contact.z);
        warning = contact.z > surface.height ? 'Out' : surface.material === 'glass' ? 'Glass first' : 'Fence first';
      }
    }
    return { placement: this.#placement, label: this.label, target: this.target, stance: this.stance,
      charge: this.#charge, overpower: this.overpower, safeCharge: this.#safeCharge,
      loft: this.loft, trajectoryLabel: this.trajectoryLabel,
      start: contactStart, velocity, flightTime, landing, contact, warning };
  }
}
