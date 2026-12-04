import PlayerController from './PlayerController.js';
import MathUtils from './MathUtils.js';
import Court from './Court.js';
import PhysicsWorld from './PhysicsWorld.js';
import AIShotPressure from './AIShotPressure.js';
import BackwallBoast from './BackwallBoast.js';
import ShotContactError from './ShotContactError.js';
import ShotSelector from './ShotSelector.js';

export default class AIController extends PlayerController {
  static REACTION = Object.freeze({ easy: .25, medium: .15, hard: .08 });
  static BACKWALL_BOAST_CHANCE = .15;
  static WIDE_CROSSCOURT = Object.freeze({ minDepth: 5, minAim: .9, minQuality: .9 });
  #cooldown = 0;
  #random;
  #boastSeed;
  #contactSeed;
  #readingRebound = false;
  #servePlacement = 0.8;
  #servePower = 0.4;
  #secondServePlacement = .25;
  #secondServePower = .5;
  #racketSide = 0;
  #waitingForGlass = false;
  #partnerSpace = null;
  #reactionRandom;
  #trackedShot = null;
  #difficulty = null;
  #response = { delay: 0, reach: 1.2, minAge: .22, minHeight: .2, maxHeight: 2.8, cooldown: .5 };
  #movementTarget = null;
  #pressure = new AIShotPressure();
  #aim = { x: .7, y: 0 };
  constructor(seed = 10) {
    super(); this.#random = MathUtils.seeded(seed);
    this.#reactionRandom = MathUtils.seeded(Math.imul(seed + 911, 2654435761));
    this.#boastSeed = Math.imul(seed + 1777, 2654435761);
    this.#contactSeed = Math.imul(seed + 2939, 2654435761);
  }
  get kind() { return 'ai'; }
  get waitingForGlass() { return this.#waitingForGlass; }
  get yieldingToPartner() { return this.#partnerSpace !== null; }
  get contactSeed() { return this.#contactSeed; }
  get readingRebound() { return this.#readingRebound; }
  contactPressure(player, ball, rules, difficulty = this.#difficulty ?? 'easy') {
    return rules.lastTeam === player.team ? 0 : this.#pressure.evaluate(player, ball, difficulty);
  }
  sample(context, dt) {
    this.#cooldown = Math.max(0, this.#cooldown - dt);
    const { player, ball, rules, chaser, intercept, phase, server, end, serveAge } = context;
    const difficulty = context.difficulty ?? 'easy';
    if (ball.active && (this.#trackedShot !== ball.shotId || this.#difficulty !== difficulty)) {
      this.#trackedShot = ball.shotId; this.#difficulty = difficulty;
      const vary = (value, spread) => value + (this.#reactionRandom() * 2 - 1) * spread;
      const base = AIController.REACTION[difficulty] ?? AIController.REACTION.easy;
      this.#response = { delay: vary(base, base * .2), reach: vary(1.2, .06), minAge: vary(.22, .02),
        minHeight: vary(.2, .02), maxHeight: vary(2.8, .06), cooldown: vary(.5, .05) };
      this.#aim = { x: (this.#reactionRandom() < .5 ? -1 : 1) * vary(.75, .2), y: -end * .3 };
    }
    const rebound = ball.fenceRebound;
    const readTime = (ShotContactError.FENCE_READ_TIME[difficulty] ?? .16) *
      (this.#response.delay / (AIController.REACTION[difficulty] ?? .25));
    this.#readingRebound = Boolean(ball.active && rules.lastTeam !== player.team && rebound?.deflected && rebound.age < readTime);
    this.#waitingForGlass = Boolean(context.waitForBackGlass && player.id === chaser && rules.lastTeam !== player.team);
    if (rules.lastTeam === player.team) this.#racketSide = 0;
    const bounds = Court.laneBounds(player.lane, end);
    const homeDepth = rules.lastTeam === player.team ? (context.recoveryDepth ?? 3.6) : rules.service ? Court.SERVICE_LINE + 1 : 6.5;
    let target = { x: Court.laneCenter(player.lane, end), y: end * homeDepth };
    let shot = null;
    if (phase === 'serve') {
      const second = context.serveAttempt > 1;
      if (player.id === server && serveAge > 1.2 && !this.#cooldown) {
        shot = { type: 'defense', charge: second ? this.#secondServePower : this.#servePower }; this.#cooldown = 0.8;
      }
      const difference = (second ? this.#secondServePlacement : this.#servePlacement) - context.servePlacement;
      const aimX = player.id === server && Math.abs(difference) > .015 ? -Math.sign(player.x) * Math.sign(difference) : 0;
      return { move: { x: 0, y: 0 }, aim: { x: aimX, y: 0 }, shot };
    }
    if (rules.lastTeam !== player.team) this.#pressure.observe(player, ball, this.#response.delay);
    const partnerSpace = this.#givePartnerSpace(context, bounds, end);
    if (partnerSpace) {
      this.#waitingForGlass = false;
      this.#movementTarget = partnerSpace;
      return { move: MathUtils.normalize((partnerSpace.x - player.x) * 2.5, (partnerSpace.y - player.y) * 2.5),
        aim: { x: 0, y: -end * .3 }, shot: null };
    }
    if (ball.active && rules.lastTeam !== player.team && (ball.age < this.#response.delay || this.#readingRebound)) {
      // Continue the previous recovery while reading the new shot. Do not head
      // toward its predicted interception point before the reaction has elapsed.
      // Retain the glass plan so slowing below the speed threshold during
      // reaction does not turn a planned rebound into a rushed early swing.
      const previous = this.#movementTarget ?? player;
      return { move: MathUtils.normalize((previous.x - player.x) * 2.5, (previous.y - player.y) * 2.5), aim: this.#aim, shot: null };
    }
    if (ball.active && rules.lastTeam !== player.team && player.id === chaser && intercept) {
      // Intercept with the racket beside the body, rather than putting the torso on the ball path.
      let side = this.#racketSide || Math.sign(Court.laneCenter(player.lane, end) - intercept.x) || -end * player.lane;
      if (Math.abs(MathUtils.clamp(intercept.x + side * .72, bounds.min, bounds.max) - intercept.x) < .5) side *= -1;
      this.#racketSide = side;
      target = { x: MathUtils.clamp(intercept.x + side * .72, bounds.min, bounds.max),
        y: MathUtils.clamp(intercept.y * end + 0.16, 0.65, 9.4) * end };
      const distance = MathUtils.distance(player, ball);
      const canReceive = !rules.service || (rules.landed && player.id === rules.receiver);
      const response = this.#response;
      if (!this.#waitingForGlass && canReceive && ball.y * end > 0 && distance < response.reach && ball.z < response.maxHeight && ball.z > response.minHeight && ball.age > response.minAge && !this.#cooldown) {
        // Keep attempting reachable contacts. Mishits are resolved physically
        // at racket contact instead of skipping a swing for two seconds.
        const pressure = this.contactPressure(player, ball, rules, difficulty);
        // A separate roll stays fixed for the incoming stroke without changing
        // ordinary shot randomness. Only a genuine running, weak-rebound save
        // qualifies; planned glass waits and emergency lobs retain priority.
        const boastRoll = MathUtils.seeded(this.#boastSeed ^ Math.imul(ball.shotId + 1, 73856093))();
        if (phase === 'rally' && pressure <= AIShotPressure.LOB_PRESSURE && boastRoll < AIController.BACKWALL_BOAST_CHANCE) {
          const boast = { type: 'defense', charge: .1, aim: { x: 0, y: end }, approach: BackwallBoast.capture(player, ball, end) };
          if (BackwallBoast.power(player, ball, rules, boast, end) !== null) {
            this.#cooldown = response.cooldown;
            this.#movementTarget = { x: player.x, y: player.y };
            return { move: { x: 0, y: 0 }, aim: boast.aim, shot: boast, planted: true };
          }
        }
        const overheadRoll = this.#random();
        const glassDefense = rules.wallRebound && Math.abs(player.y) > 6 && ball.z < 1.85;
        const defensive = pressure > AIShotPressure.BLOCK_PRESSURE || glassDefense || ball.z < 0.65 || (ball.z < 1.9 && (Math.abs(player.y) > 7.5 || this.#random() < 0.18));
        shot = { type: defensive ? 'defense' : 'attack', charge: defensive ? (this.#random() < (glassDefense ? .8 : .5) ? 0.55 : 0.1) : (ball.z > 2.1 && overheadRoll < 0.6 ? 0.65 : 0.13) };
        const wide = AIController.WIDE_CROSSCOURT;
        if (!defensive && ball.z < ShotSelector.HIGH_CONTACT && Math.abs(ball.y) >= wide.minDepth &&
          Math.abs(this.#aim.x) >= wide.minAim && this.#aim.x * ball.x < 0 &&
          ShotSelector.contactQuality(player, ball, pressure) >= wide.minQuality) {
          shot.type = 'neutral';
          shot.aim = { x: Math.sign(this.#aim.x), y: 0 };
        }
        this.#cooldown = response.cooldown;
      }
    }
    const mustYield = this.#waitingForGlass || rules.lastTeam === player.team || player.id !== chaser || this.#cooldown > 0 ||
      (rules.service && (!rules.landed || player.id !== rules.receiver));
    if (!shot && mustYield) target = this.#giveBallSpace(player, ball, target, bounds, end);
    const move = MathUtils.normalize((target.x - player.x) * 2.5, (target.y - player.y) * 2.5);
    this.#movementTarget = target;
    return { move, aim: this.#aim, shot };
  }
  #givePartnerSpace({ player, partner, rules, phase }, bounds, end) {
    const preparing = partner?.team === player.team && partner.controller.kind === 'human' &&
      (partner.controller.charge > 0 || partner.pending || partner.swing > 0);
    if (phase !== 'rally' || !preparing || rules.lastTeam === player.team ||
      (rules.service && partner.id !== rules.receiver)) {
      this.#partnerSpace = null;
      return null;
    }
    // Keep the escape position through the swing, rather than returning as soon
    // as the fish separate and repeatedly crowding the same preparation.
    if (this.#partnerSpace?.partnerId === partner.id) return this.#partnerSpace;
    if (MathUtils.distance(player, partner) > 1.2) return null;
    const side = Math.sign(player.x - partner.x) || -end * player.lane;
    const x = MathUtils.clamp(partner.x + side * 1.6, bounds.min, bounds.max);
    let target = { x, y: player.y };
    if (Math.abs(x - partner.x) < 1.4) {
      // Near side glass, step along the court instead of into the wall or
      // crossing through the partner. Back glass requires a step forward.
      let depth = MathUtils.clamp(partner.y * end + 1.6, .65, 9.4);
      if (Math.abs(depth - partner.y * end) < 1.4) depth = MathUtils.clamp(partner.y * end - 1.6, .65, 9.4);
      target = { x: player.x, y: depth * end };
    }
    this.#partnerSpace = { ...target, partnerId: partner.id };
    return this.#partnerSpace;
  }
  #giveBallSpace(player, ball, target, bounds, end) {
    const velocity = ball.velocity;
    if (!ball.active || !velocity || !ball.position) return target;
    const ownVelocity = player.velocity;
    const dx = ball.x - player.x, dy = ball.y - player.y;
    const speed = ball.speed ?? 1;
    const vx = velocity.x * speed - ownVelocity.x, vy = velocity.y * speed - ownVelocity.y;
    const speedSquared = vx * vx + vy * vy;
    if (speedSquared < .1) return target;
    if (dx * vx + dy * vy >= 0) return target;
    const time = MathUtils.clamp(-(dx * vx + dy * vy) / speedSquared, 0, .5);
    const future = PhysicsWorld.trajectory(ball.position, velocity, time * speed, ball.spin).position;
    const futurePlayer = { x: player.x + ownVelocity.x * time, y: player.y + ownVelocity.y * time };
    if (future.z < .2 || future.z > 1.65 || MathUtils.distance(future, futurePlayer) > .6) return target;
    const side = Math.sign(player.x - future.x) || -end * player.lane;
    const first = MathUtils.clamp(future.x + side * .85, bounds.min, bounds.max);
    const other = MathUtils.clamp(future.x - side * .85, bounds.min, bounds.max);
    const escapeX = Math.abs(first - future.x) >= .6 ? first : other;
    return { x: escapeX, y: player.y };
  }
  reset() {
    this.#cooldown = 0; this.#racketSide = 0; this.#waitingForGlass = false;
    this.#partnerSpace = null;
    this.#readingRebound = false;
    this.#trackedShot = null; this.#difficulty = null; this.#movementTarget = null;
    this.#pressure.reset();
    this.#servePlacement = this.#random() < .5 ? .15 : .85;
    this.#servePower = this.#random() < .08 ? .8 + this.#random() * .16 : .25 + this.#random() * .35;
    this.#secondServePlacement = .18 + this.#random() * .16;
    this.#secondServePower = .44 + this.#random() * .1;
  }
}
