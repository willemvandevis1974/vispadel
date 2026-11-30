/** Controllers produce commands; they never move players or change match state. */
export default class PlayerController {
  get kind() { return 'controller'; }
  get charge() { return 0; }
  sample(_context, _dt) { return { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shot: null }; }
  reset() {}
  dispose() {}
}
