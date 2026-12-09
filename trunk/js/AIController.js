import PlayerController from './PlayerController.js';
import MathUtils from './MathUtils.js';
import Court from './Court.js';
import PhysicsWorld from './PhysicsWorld.js';
import AIShotPressure from './AIShotPressure.js';
import BackwallBoast from './BackwallBoast.js';
import ShotSelector from './ShotSelector.js';
import AIProfile from './AIProfile.js';
import AILobReturn from './AILobReturn.js';

export default class AIController extends PlayerController {
  static SETUP_TIME = Object.freeze(Object.fromEntries(
    Object.entries(AIProfile.LEVELS).map(([difficulty, profile]) => [difficulty, profile.setupTime])));
  static BACKWALL_BOAST_CHANCE = .15;
  static STRAIGHT_AIM_CHANCE = .25;
  static WIDE_CROSSCOURT = Object.freeze({ minDepth: 5, minAim: .9, minQuality: .9 });
  #serveCooldown = 0;
  #random;
  #boastSeed;
  #contactSeed;
  #lobRandom;
  #servePlacement = 0.8;
  #servePower = 0.4;
  #secondServePlacement = .25;
  #secondServePower = .5;
  #racketSide = 0;
  #waitingForGlass = false;
  #partnerSpace = null;
  #preparationRandom;
  #trackedShot = null;
  #difficulty = null;
  #setupTime = 0;
  #windup = 0;
  #swungShot = null;
  #movementTarget = null;
  #pressure = new AIShotPressure();
  #aim = { x: .7, y: 0 };
  constructor(seed = 10) {
    super(); this.#random = MathUtils.seeded(seed);
    this.#preparationRandom = MathUtils.seeded(Math.imul(seed + 911, 2654435761));
    this.#boastSeed = Math.imul(seed + 1777, 2654435761);
    this.#contactSeed = Math.imul(seed + 2939, 2654435761);
    this.#lobRandom = MathUtils.seeded(Math.imul(seed + 4093, 2654435761));
  }
  get kind() { return 'ai'; }
  get waitingForGlass() { return this.#waitingForGlass; }
  get yieldingToPartner() { return this.#partnerSpace !== null; }
  get contactSeed() { return this.#contactSeed; }
  plansBajada(ball, chance) {
    const seed = this.#contactSeed ^ Math.imul(ball.shotId + 1, 15485863);
    return MathUtils.seeded(seed)() < chance;
  }
  static canReturn(player, ball, rules, end, plan) {
    return ball.active && rules.lastTeam !== player.team && ball.y * end >= 0 &&
      (!rules.service || (rules.landed && player.id === rules.receiver)) &&
      ball.z >= .2 && ball.z <= 2.8 && MathUtils.distance(player, ball) <= 1.2 &&
      !AILobReturn.shouldWait(player, ball, rules, end, plan);
  }
  contactPressure(player, ball, rules, difficulty = this.#difficulty ?? 'easy') {
    return rules.lastTeam === player.team ? 0 : this.#pressure.evaluate(player, ball, difficulty);
  }
  sample(context, dt) {
    this.#serveCooldown = Math.max(0, this.#serveCooldown - dt);
    const { player, ball, rules, chaser, intercept, phase, server, end, serveAge } = context;
    const difficulty = context.difficulty ?? 'easy';
    const profile = AIProfile.forDifficulty(difficulty);
    this.#observeShot(context, profile);
    this.#waitingForGlass = Boolean(context.waitForBackGlass && player.id === chaser && rules.lastTeam !== player.team);
    if (rules.lastTeam === player.team) this.#racketSide = 0;
    const bounds = Court.laneBounds(player.lane, end);
    const homeDepth = rules.lastTeam === player.team ? (context.recoveryDepth ?? 3.6) : rules.service ? Court.SERVICE_LINE + 1 : 6.5;
    let target = { x: Court.laneCenter(player.lane, end), y: end * homeDepth };
    let shot = null;
    if (phase === 'serve') {
      const second = context.serveAttempt > 1;
      if (player.id === server && serveAge > 1.2 && !this.#serveCooldown) {
        shot = { type: 'defense', charge: second ? this.#secondServePower : this.#servePower }; this.#serveCooldown = 0.8;
      }
      const difference = (second ? this.#secondServePlacement : this.#servePlacement) - context.servePlacement;
      const aimX = player.id === server && Math.abs(difference) > .015 ? -Math.sign(player.x) * Math.sign(difference) : 0;
      return { move: { x: 0, y: 0 }, aim: { x: aimX, y: 0 }, shot };
    }
    const partnerSpace = this.#givePartnerSpace(context, bounds, end);
    if (partnerSpace) {
      this.#waitingForGlass = false;
      this.#windup = 0;
      this.#movementTarget = partnerSpace;
      return { move: MathUtils.normalize((partnerSpace.x - player.x) * 2.5, (partnerSpace.y - player.y) * 2.5),
        aim: { x: 0, y: -end * .3 }, shot: null };
    }
    const incoming = ball.active && rules.lastTeam !== player.team;
    const preparing = incoming && player.id === chaser && intercept;
    if (incoming && !preparing) target.y = this.#movementTarget?.y ?? player.y;
    if (incoming && Number.isFinite(context.shadeX)) {
      target.x = MathUtils.clamp(target.x + MathUtils.clamp(context.shadeX - target.x, -.85, .85), bounds.min, bounds.max);
    }
    if (preparing) {
      // Intercept with the racket beside the body, rather than putting the torso on the ball path.
      let side = this.#racketSide || Math.sign(Court.laneCenter(player.lane, end) - intercept.x) || -end * player.lane;
      if (Math.abs(MathUtils.clamp(intercept.x + side * .72, bounds.min, bounds.max) - intercept.x) < .5) side *= -1;
      this.#racketSide = side;
      // Make room for the inbound pass by moving aside while setting up for the rebound.
      const offset = this.#waitingForGlass && !context.bajadaAt ? 1.35 : .72;
      const stanceX = MathUtils.clamp(intercept.x + side * offset, bounds.min, bounds.max);
      target = { x: stanceX,
        y: MathUtils.clamp(intercept.y * end + 0.16, 0.65, 9.4) * end };
    }
    const distanceToStance = MathUtils.distance(player, target);
    const settled = preparing ? MathUtils.clamp((2 - distanceToStance) / 1.25, 0, 1) : 0;
    this.#windup = MathUtils.clamp(this.#windup + dt * (settled / profile.windup - (1 - settled) * 2), 0, 1);
    if (!context.contactManaged && player.id === chaser) {
      shot = this.returnShot(context);
      if (shot?.planted) {
        this.#movementTarget = { x: player.x, y: player.y };
        return { move: { x: 0, y: 0 }, aim: shot.aim, shot, planted: true };
      }
    }
    const mustYield = this.#waitingForGlass || !incoming || player.id !== chaser ||
      (rules.service && (!rules.landed || player.id !== rules.receiver));
    if (!shot && mustYield) target = this.#giveBallSpace(player, ball, target, bounds, end);
    const move = MathUtils.normalize((target.x - player.x) * 2.5, (target.y - player.y) * 2.5);
    this.#movementTarget = target;
    return { move, aim: this.#aim, shot };
  }
  #observeShot({ player, ball, rules, end, difficulty = 'easy' }, profile) {
    if (!ball.active || player.team === rules.lastTeam) return;
    if (this.#trackedShot !== ball.shotId || this.#difficulty !== difficulty) {
      if (this.#trackedShot !== ball.shotId) this.#windup = 0;
      this.#trackedShot = ball.shotId;
      this.#difficulty = difficulty;
      const vary = (value, spread) => value + (this.#preparationRandom() * 2 - 1) * spread;
      this.#setupTime = vary(profile.setupTime, profile.setupTime * .2);
      const direction = this.#preparationRandom() * 2 - 1;
      const lateral = vary(.75, .2);
      const straight = lateral < AIController.WIDE_CROSSCOURT.minAim && Math.abs(direction) < AIController.STRAIGHT_AIM_CHANCE;
      this.#aim = { x: straight ? 0 : Math.sign(direction) * lateral, y: -end * .3 };
    }
    this.#pressure.observe(player, ball, this.#setupTime, profile.maxSpeed);
  }

  returnShot(context) {
    const { player, ball, rules, end, difficulty = 'easy' } = context;
    if (this.yieldingToPartner || this.#swungShot === ball.shotId || !AIController.canReturn(player, ball, rules, end, context)) return null;
    const profile = AIProfile.forDifficulty(difficulty);
    this.#observeShot(context, profile);
    this.#swungShot = ball.shotId;
    const pressure = this.contactPressure(player, ball, rules, difficulty);
    const boastRoll = MathUtils.seeded(this.#boastSeed ^ Math.imul(ball.shotId + 1, 73856093))();
    if (!this.#waitingForGlass && pressure <= AIShotPressure.LOB_PRESSURE && boastRoll < AIController.BACKWALL_BOAST_CHANCE) {
      const boast = { type: 'defense', charge: .1, aim: { x: 0, y: end }, approach: BackwallBoast.capture(player, ball, end) };
      if (BackwallBoast.power(player, ball, rules, boast, end) !== null) return { ...boast, planted: true };
    }

    const overheadRoll = this.#random();
    if (rules.lastStroke === 'Lob') {
      const lobReply = AILobReturn.choose(player, ball, rules, end, {
        charge: MathUtils.lerp(.13, profile.attackCharge, this.#windup),
        pressure, aim: this.#aim, variation: this.#lobRandom() * 2 - 1, choice: this.#lobRandom()
      });
      if (lobReply) return lobReply;
    }
    const glassDefense = rules.wallRebound && Math.abs(player.y) > 6 && ball.z < 1.85;
    const defensive = pressure > AIShotPressure.BLOCK_PRESSURE || glassDefense || ball.z < .65 ||
      (ball.z < 1.9 && (Math.abs(player.y) > 7.5 || this.#random() < .18));
    if (defensive) return { type: 'defense', charge: this.#random() < (glassDefense ? .8 : .5) ? .55 : .1, aim: this.#aim };

    const wide = AIController.WIDE_CROSSCOURT;
    if (ball.z < ShotSelector.HIGH_CONTACT && Math.abs(ball.y) >= wide.minDepth &&
      Math.abs(this.#aim.x) >= wide.minAim && this.#aim.x * ball.x < 0 &&
      ShotSelector.contactQuality(player, ball, pressure) >= wide.minQuality) {
      return { type: 'neutral', charge: .13, aim: { x: Math.sign(this.#aim.x), y: 0 } };
    }
    const maxCharge = ball.z > 2.1 && overheadRoll < .6 ? profile.attackCharge : .13;
    return { type: 'attack', charge: MathUtils.lerp(.13, maxCharge, this.#windup), aim: this.#aim };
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
    this.#serveCooldown = 0; this.#racketSide = 0; this.#waitingForGlass = false;
    this.#partnerSpace = null;
    this.#windup = 0; this.#swungShot = null;
    this.#trackedShot = null; this.#difficulty = null; this.#movementTarget = null;
    this.#pressure.reset();
    this.#servePlacement = this.#random() < .5 ? .15 : .85;
    this.#servePower = this.#random() < .08 ? .8 + this.#random() * .16 : .25 + this.#random() * .35;
    this.#secondServePlacement = .18 + this.#random() * .16;
    this.#secondServePower = .44 + this.#random() * .1;
  }
}
