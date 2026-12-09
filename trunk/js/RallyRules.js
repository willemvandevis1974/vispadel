import Court from './Court.js';

export default class RallyRules {
  static OWN_SIDE_BOUNCE = 'Ball bounced on the hitter’s side';

  #court;
  #score;
  #lastTeam;
  #lastPlayer;
  #bounces = 0;
  #landed = false;
  #service = false;
  #serverEnd;
  #serverX;
  #receiver;
  #netLet = false;
  #netContact = false;
  #netPosition = null;
  #firstBounce = null;
  #call = null;
  #result = null;
  #wall = false;
  #glassContacts = 0;
  #lastStroke = null;
  constructor(court, score) { this.#court = court; this.#score = score; }
  get lastTeam() { return this.#lastTeam; }
  get lastPlayer() { return this.#lastPlayer; }
  get lastStroke() { return this.#lastStroke; }
  get bounces() { return this.#bounces; }
  get landed() { return this.#landed; }
  get service() { return this.#service; }
  get wallRebound() { return this.#wall; }
  get glassContacts() { return this.#glassContacts; }
  get receiver() { return this.#receiver; }
  get result() { return this.#result; }
  get call() { return this.#call; }
  beginServe(player, x, receiver) {
    this.#lastTeam = player.team; this.#lastPlayer = player.id;
    this.#serverEnd = this.#score.end(player.team); this.#serverX = x;
    this.#receiver = receiver; this.#service = true; this.#netLet = false;
    this.#netContact = false;
    this.#netPosition = null; this.#firstBounce = null; this.#call = null;
    this.#bounces = 0; this.#landed = false; this.#result = null; this.#wall = false; this.#glassContacts = 0;
    this.#lastStroke = null;
  }
  floor(x, y) {
    if (this.#result) return this.#result;
    const team = this.#score.teamAt(y);
    const position = { x, y, z: Court.BALL_RADIUS };
    if (!this.#landed) {
      if (team === this.#lastTeam) {
        const net = this.#netContact || this.#netLet;
        const reason = this.#netContact ? 'Ball hit the net' : RallyRules.OWN_SIDE_BOUNCE;
        return this.#lose(this.#lastTeam, reason, net ? { kind: 'net', position: this.#netPosition } : { kind: 'floor', position });
      }
      if (this.#service && !this.#court.isServiceBox(x, y, this.#serverEnd, this.#serverX)) {
        return this.#fault('Serve outside the diagonal box', { kind: 'service-box', position,
          end: -this.#serverEnd, side: -Math.sign(this.#serverX) });
      }
      this.#landed = true; this.#bounces = 1;
      this.#firstBounce = position;
      return null;
    }
    if (this.#service && this.#netLet) return this.#let();
    return this.#win(this.#lastTeam, 'Double bounce', { kind: 'double-bounce', position, first: this.#firstBounce });
  }
  wall(x, y, material, contact = null) {
    if (this.#result) return this.#result;
    const team = this.#score.teamAt(y);
    const call = { kind: 'wall', ...contact };
    if (this.#service && material === 'fence') return this.#fault('Serve touched the fence', call);
    if (!this.#landed) {
      if (team !== this.#lastTeam) return this.#lose(this.#lastTeam, 'Glass or fence before the floor', call);
      if (material === 'fence' || this.#service) return this.#lose(this.#lastTeam, 'Return hit your own fence', call);
    }
    // Back + side glass (in either order) stays live. Only floor bounces are counted.
    if (material === 'glass') { this.#wall = true; this.#glassContacts++; }
    return null;
  }
  net(position = null) {
    if (this.#service) this.#netLet = true;
    else this.#netContact = true;
    this.#netPosition = position;
  }
  hit(player, ball, stroke = null) {
    if (this.#result) return this.#result;
    const call = { kind: 'racket', playerId: player.id, position: ball.position };
    if (player.team === this.#lastTeam) return this.#lose(player.team, 'Consecutive team contact', call);
    const ownSide = ball.y * this.#score.end(player.team) >= 0;
    if (!ownSide && !this.#landed) return this.#lose(player.team, 'Contact before the ball crossed the net', { ...call, kind: 'net' });
    if (this.#service) {
      if (!this.#landed) return this.#win(this.#lastTeam, 'Serve must bounce before the return', call);
      if (this.#netLet) return this.#let();
      if (player.id !== this.#receiver) return this.#lose(player.team, 'Wrong receiver', call);
    }
    this.#lastTeam = player.team; this.#lastPlayer = player.id;
    this.#lastStroke = stroke;
    this.#bounces = 0; this.#landed = false; this.#wall = false; this.#glassContacts = 0; this.#service = false;
    this.#netContact = false;
    this.#netPosition = null; this.#firstBounce = null;
    return null;
  }
  body(player, position = null) {
    if (this.#service && this.#netLet) return this.#let();
    return this.#lose(player.team, 'Ball touched a fish', { kind: 'fish', playerId: player.id, position });
  }
  netTouch(player) { return this.#lose(player.team, 'Player touched the net', { kind: 'net', playerId: player.id }); }
  out(exit = null, position = null) {
    // This enclosed arena has no authorized out-of-court play.
    if (this.#result) return this.#result;
    if (this.#service && this.#netLet && this.#landed) return this.#let();
    const call = { kind: 'out', axis: exit?.axis, height: exit?.height, position };
    if (this.#landed && !this.#service && this.#lastStroke === 'Smash') {
      if (exit?.axis === 'y' && exit.height === 4) return this.#win(this.#lastTeam, 'Por cuatro · over the 4 m back wall', call);
      if (exit?.axis === 'x' && exit.height === 3) return this.#win(this.#lastTeam, 'Por tres · over the 3 m side fence', call);
    }
    if (this.#landed) return this.#win(this.#lastTeam, 'Out of the enclosure after a legal bounce', call);
    const result = this.#lose(this.#lastTeam, 'Ball out before a bounce', call);
    if (exit) result.exit = exit;
    return result;
  }
  #lose(team, reason, call) {
    return this.#service && team === this.#lastTeam ? this.#fault(reason, call) : this.#win(1 - team, reason, call);
  }
  #fault(reason, call) { return this.#finish({ type: 'fault', reason }, call); }
  #let() {
    return this.#finish({ type: 'let', reason: 'Net serve · replay this serve' }, { kind: 'net', position: this.#netPosition });
  }
  #win(winner, reason, call) { return this.#finish({ type: 'point', winner, reason }, call); }
  #finish(result, call) {
    if (this.#result) return this.#result;
    this.#call = call;
    return this.#result = result;
  }
}
