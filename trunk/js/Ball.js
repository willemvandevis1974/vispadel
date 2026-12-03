export default class Ball {
  #position = { x: 0, y: -8, z: 0.7 };
  #velocity = { x: 0, y: 0, z: 0 };
  #spin = { top: 0, side: 0 };
  #active = false;
  #age = 0;
  #bounceAge = Infinity;
  #shotId = 0;
  #speed = 1;
  #rebound = null;
  #fenceRebound = null;
  #glassContacts = 0;
  #fenceContacts = 0;
  get speed() { return this.#speed; }
  set speed(value) { if (Number.isFinite(value) && value > 0) this.#speed = value; }
  // Velocity stays in trajectory units; this is the speed relative to players.
  get actualVelocity() { return Object.fromEntries(Object.entries(this.#velocity).map(([axis, value]) => [axis, value * this.#speed])); }
  get x() { return this.#position.x; } get y() { return this.#position.y; } get z() { return this.#position.z; }
  get position() { return { ...this.#position }; }
  get velocity() { return { ...this.#velocity }; }
  get spin() { return { ...this.#spin }; }
  get active() { return this.#active; }
  get age() { return this.#age; }
  get bounceAge() { return this.#bounceAge; }
  get shotId() { return this.#shotId; }
  get rebound() { return this.#rebound && { ...this.#rebound, age: this.#age - this.#rebound.time }; }
  get fenceRebound() { return this.#fenceRebound && { ...this.#fenceRebound, age: this.#age - this.#fenceRebound.time }; }
  get glassContacts() { return this.#glassContacts; }
  get fenceContacts() { return this.#fenceContacts; }
  place(x, y, z = 0.75) {
    this.#position = { x, y, z }; this.#velocity = { x: 0, y: 0, z: 0 }; this.#active = false; this.#age = 0;
    this.#rebound = null; this.#fenceRebound = null; this.#glassContacts = 0; this.#fenceContacts = 0;
  }
  launch(velocity, spin = 0) {
    this.#shotId++;
    this.#velocity = { ...velocity }; this.#spin = typeof spin === 'number' ? { top: spin, side: 0 } : { ...spin };
    this.#active = true; this.#age = 0; this.#bounceAge = Infinity;
    this.#rebound = null; this.#fenceRebound = null; this.#glassContacts = 0; this.#fenceContacts = 0;
  }
  stop() { this.#active = false; }
  recordRebound(material, axis, deflected = false) {
    this.#rebound = { material, axis, deflected, time: this.#age };
    if (material === 'glass') this.#glassContacts++;
    if (material === 'fence') { this.#fenceContacts++; this.#fenceRebound = this.#rebound; }
  }
  advance(position, velocity, dt, flightDt = dt) {
    this.#position = position; this.#velocity = velocity; this.#age += dt; this.#bounceAge += dt;
    const decay = Math.exp(-flightDt * 0.8); this.#spin.top *= decay; this.#spin.side *= decay;
  }
  collide(position, velocity, floor = false) {
    this.#position = position; this.#velocity = velocity;
    if (floor) { this.#bounceAge = 0; delete this.#spin.lift; }
  }
  snapshot() { return { ...this.#position, vx: this.#velocity.x, vy: this.#velocity.y, vz: this.#velocity.z, spin: this.spin, active: this.#active }; }
}
