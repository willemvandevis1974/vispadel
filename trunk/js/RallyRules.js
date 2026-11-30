export default class RallyRules {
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
  #result = null;
  #wall = false;
  #glassContacts = 0;
  #lastStroke = null;
  constructor(court, score) { this.#court = court; this.#score = score; }
  get lastTeam() { return this.#lastTeam; }
  get lastPlayer() { return this.#lastPlayer; }
  get bounces() { return this.#bounces; }
  get landed() { return this.#landed; }
  get service() { return this.#service; }
  get wallRebound() { return this.#wall; }
  get glassContacts() { return this.#glassContacts; }
  get receiver() { return this.#receiver; }
  get result() { return this.#result; }
  beginServe(player, x, receiver) {
    this.#lastTeam = player.team; this.#lastPlayer = player.id;
    this.#serverEnd = this.#score.end(player.team); this.#serverX = x;
    this.#receiver = receiver; this.#service = true; this.#netLet = false;
    this.#bounces = 0; this.#landed = false; this.#result = null; this.#wall = false; this.#glassContacts = 0;
    this.#lastStroke = null;
  }
  floor(x, y) {
    if (this.#result) return this.#result;
    const team = this.#score.teamAt(y);
    if (!this.#landed) {
      if (team === this.#lastTeam) return this.#lose(this.#lastTeam, 'Ball bounced on your own side');
      if (this.#service && !this.#court.isServiceBox(x, y, this.#serverEnd, this.#serverX)) return this.#fault('Serve outside the diagonal box');
      this.#landed = true; this.#bounces = 1;
      return null;
    }
    if (this.#service && this.#netLet) return this.#let();
    return this.#win(this.#lastTeam, 'Double bounce');
  }
  wall(x, y, material) {
    if (this.#result) return this.#result;
    const team = this.#score.teamAt(y);
    if (this.#service && material === 'fence') return this.#fault('Serve touched the fence');
    if (!this.#landed) {
      if (team !== this.#lastTeam) return this.#lose(this.#lastTeam, 'Glass or fence before the floor');
      if (material === 'fence' || this.#service) return this.#lose(this.#lastTeam, 'Return hit your own fence');
    }
    // Back + side glass (in either order) stays live. Only floor bounces are counted.
    if (material === 'glass') { this.#wall = true; this.#glassContacts++; }
    return null;
  }
  net() { if (this.#service) this.#netLet = true; }
  hit(player, ball, stroke = null) {
    if (this.#result) return this.#result;
    if (player.team === this.#lastTeam) return this.#lose(player.team, 'Consecutive team contact');
    const ownSide = ball.y * this.#score.end(player.team) >= 0;
    if (!ownSide && !this.#landed) return this.#lose(player.team, 'Contact before the ball crossed the net');
    if (this.#service) {
      if (!this.#landed) return this.#win(this.#lastTeam, 'Serve must bounce before the return');
      if (this.#netLet) return this.#let();
      if (player.id !== this.#receiver) return this.#lose(player.team, 'Wrong receiver');
    }
    this.#lastTeam = player.team; this.#lastPlayer = player.id;
    this.#lastStroke = stroke;
    this.#bounces = 0; this.#landed = false; this.#wall = false; this.#glassContacts = 0; this.#service = false;
    return null;
  }
  body(player) {
    if (this.#service && this.#netLet) return this.#let();
    return this.#lose(player.team, 'Ball touched a fish');
  }
  netTouch(player) { return this.#lose(player.team, 'Player touched the net'); }
  out(exit = null) {
    // This enclosed arena has no authorized out-of-court play.
    if (this.#service && this.#netLet && this.#landed) return this.#let();
    if (this.#landed && !this.#service && this.#lastStroke === 'Smash') {
      if (exit?.axis === 'y' && exit.height === 4) return this.#win(this.#lastTeam, 'Por cuatro · over the 4 m back wall');
      if (exit?.axis === 'x' && exit.height === 3) return this.#win(this.#lastTeam, 'Por tres · over the 3 m side fence');
    }
    return this.#landed ? this.#win(this.#lastTeam, 'Out of the enclosure after a legal bounce') : this.#lose(this.#lastTeam, 'Ball out before a bounce');
  }
  #lose(team, reason) { return this.#service && team === this.#lastTeam ? this.#fault(reason) : this.#win(1 - team, reason); }
  #fault(reason) { return this.#result ??= { type: 'fault', reason }; }
  #let() { return this.#result ??= { type: 'let', reason: 'Net serve · replay this serve' }; }
  #win(winner, reason) { return this.#result ??= { type: 'point', winner, reason }; }
}
