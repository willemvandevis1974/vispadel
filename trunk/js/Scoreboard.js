export default class Scoreboard {
  #mode;
  #points = [0, 0];
  #games = [0, 0];
  #sets = [0, 0];
  #history = [];
  #serverIndex = 0;
  #tieStart = 0;
  #tieBreak = false;
  #ends = [-1, 1];
  #winner = null;
  #order = [0, 2, 1, 3];
  constructor(mode = 'match') { this.#mode = mode; }
  get mode() { return this.#mode; }
  get points() { return [...this.#points]; }
  get games() { return [...this.#games]; }
  get sets() { return [...this.#sets]; }
  get history() { return this.#history.map(set => [...set]); }
  get tieBreak() { return this.#tieBreak; }
  get winner() { return this.#winner; }
  get server() {
    if (!this.#tieBreak) return this.#order[this.#serverIndex % 4];
    const total = this.#points[0] + this.#points[1];
    return this.#order[(this.#tieStart + (total ? 1 + Math.floor((total - 1) / 2) : 0)) % 4];
  }
  get serveRight() { return (this.#points[0] + this.#points[1]) % 2 === 0; }
  end(team) { return this.#ends[team]; }
  teamAt(y) { return Math.sign(y || -1) === this.#ends[0] ? 0 : 1; }
  pointText(team) {
    if (this.#mode === 'arcade' || this.#tieBreak) return String(this.#points[team]);
    if (Math.min(...this.#points) >= 3) return this.#points[team] > this.#points[1 - team] ? 'AD' : '40';
    return ['0', '15', '30', '40'][Math.min(this.#points[team], 3)];
  }
  award(team) {
    if (this.#winner !== null) return { match: true, winner: this.#winner };
    this.#points[team]++;
    const other = 1 - team;
    const event = { point: true, team };
    if (this.#mode === 'arcade') {
      if (this.#points[team] >= 11 && this.#points[team] - this.#points[other] >= 2) {
        this.#winner = team; event.match = true;
      }
      // A compact arcade format: serve changes every two points, and each point after 10–10.
      const total = this.#points[0] + this.#points[1];
      if (Math.min(...this.#points) >= 10 || total % 2 === 0) this.#serverIndex++;
      if (total % 6 === 0) this.#changeEnds(event);
      return event;
    }
    if (this.#tieBreak) {
      const total = this.#points[0] + this.#points[1];
      if (this.#points[team] >= 7 && this.#points[team] - this.#points[other] >= 2) {
        this.#games[team]++;
        this.#serverIndex = (this.#tieStart + 1) % 4;
        this.#finishSet(team, event);
      } else if (total % 6 === 0) this.#changeEnds(event);
      return event;
    }
    if (this.#points[team] >= 4 && this.#points[team] - this.#points[other] >= 2) {
      this.#games[team]++;
      this.#points = [0, 0]; this.#serverIndex = (this.#serverIndex + 1) % 4;
      event.game = true;
      if ((this.#games[0] + this.#games[1]) % 2 === 1) this.#changeEnds(event);
      if (this.#games[team] >= 6 && this.#games[team] - this.#games[other] >= 2) this.#finishSet(team, event);
      else if (this.#games[0] === 6 && this.#games[1] === 6) { this.#tieBreak = true; this.#tieStart = this.#serverIndex; event.tieBreak = true; }
    }
    return event;
  }
  #changeEnds(event) { this.#ends = this.#ends.map(end => -end); event.changeEnds = true; }
  #finishSet(team, event) {
    if (this.#tieBreak) this.#changeEnds(event);
    this.#history.push([...this.#games]); this.#sets[team]++;
    this.#games = [0, 0]; this.#points = [0, 0]; this.#tieBreak = false;
    event.set = true;
    if (this.#sets[team] === 2) { this.#winner = team; event.match = true; }
  }
}
