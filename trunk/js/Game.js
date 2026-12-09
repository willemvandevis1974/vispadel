import Court from './Court.js';
import Ball from './Ball.js';
import Scoreboard from './Scoreboard.js';
import RallyRules from './RallyRules.js';
import PhysicsWorld from './PhysicsWorld.js';
import Player from './Player.js';
import PlayerController from './PlayerController.js';
import InputManager from './InputManager.js';
import KeyboardController from './KeyboardController.js';
import AIController from './AIController.js';
import AIProfile from './AIProfile.js';
import ShotSelector from './ShotSelector.js';
import Camera from './Camera.js';
import Renderer from './Renderer.js';
import ParticleSystem from './ParticleSystem.js';
import AudioManager from './AudioManager.js';
import MathUtils from './MathUtils.js';
import ServePlanner from './ServePlanner.js';
import BodyCollider from './BodyCollider.js';
import FishNames from './FishNames.js';
import InterceptionPlanner from './InterceptionPlanner.js';
import AIRecoveryPlanner from './AIRecoveryPlanner.js';
import AIShotTactics from './AIShotTactics.js';
import AIBallRead from './AIBallRead.js';
import CourtView from './CourtView.js';
import FirstPersonRenderer from './FirstPersonRenderer.js';

export default class Game {
  static STEP = 1 / 120;
  static POINT_BREAK = 2.3;
  static DEEP_LANDING = 5.5;
  static POINT_BALL_FLIGHT = 0.55;
  static OUT_BALL_FLIGHT = 0.85;
  static POINT_BALL_FADE = 0.22;
  static #SHOT_SOUNDS = { Smash: 'smash', 'Sidewall boast': 'sidewall-boast', Contrapared: 'boast' };
  #settings; #court; #ball; #score; #rules; #physics; #shots; #tactics; #camera; #renderer; #particles; #audio; #input;
  #players = [];
  #spectating = false;
  #playControllers = new Map();
  #phase = 'ready'; #paused = false; #time = 0;
  #listeners = new Map();
  #accumulator = 0; #lastFrame = 0; #raf;
  #serveAge = 0; #serveToss = -1; #serveAttempt = 1;
  #queuedServe = null;
  #servePlanner = new ServePlanner();
  #bodyCollider = new BodyCollider();
  #pointTimer = 0; #next = 'point'; #callTime = 0;
  #pointFlight = null;
  #planAge = 0; #plans = new Map(); #plannedShot = 0; #landing = null;
  #interceptions = new InterceptionPlanner();
  #recoveries = new AIRecoveryPlanner();
  #ballRead = new AIBallRead();
  #partnerBallRead = new AIBallRead();
  #lastShot = null; #message = null;
  #stats = { rallies: 0, hits: 0, bestRally: 0, rally: 0 };
  #uiAge = 0;
  #playerLocatorStartedAt = 0;
  #view = new CourtView();
  #firstPersonSurface;
  #firstPersonRenderer;
  #unsubscribeSettings;
  constructor(canvas, settings, firstPersonSurface = null) {
    this.#settings = settings; this.#court = new Court(); this.#ball = new Ball();
    this.#ball.speed = settings.preset.ballSpeed;
    this.#score = new Scoreboard(settings.get('mode')); this.#rules = new RallyRules(this.#court, this.#score);
    this.#particles = new ParticleSystem(); this.#camera = new Camera(this.#view);
    this.#renderer = new Renderer(canvas, this.#camera, this.#particles);
    this.#firstPersonSurface = firstPersonSurface;
    this.#audio = new AudioManager(settings);
    this.#input = new InputManager(() => {
      if (this.#phase === 'ready') this.#emit('menu');
      else this.togglePause();
    }, () => this.pause(), () => this.#phase === 'rally', this.#view);
    this.#shots = new ShotSelector();
    this.#physics = new PhysicsWorld(this.#court, (type, position, speed) => this.#effect(type, position, speed));
    this.#tactics = new AIShotTactics(this.#shots, this.#physics);
    const fish = [ ['pip',0,1], ['coral',0,-1], ['finn',1,1], ['pearl',1,-1] ];
    const playerName = settings.get('playerName') || FishNames.BY_SPRITE.pip;
    this.#players = fish.map(([sprite,team,lane],id) => new Player({ id, name: id === 0 ? playerName : FishNames.BY_SPRITE[sprite], sprite, team, lane,
      controller: id === 0 ? new KeyboardController(this.#input) : new AIController(127 + id * 91) }));
    this.#input.onReset(() => {
      for (const player of this.#players) if (player.controller instanceof KeyboardController) player.cancelShot();
    });
    this.#unsubscribeSettings = settings.onChange((key, value) => {
      if (key === 'difficulty') { this.#ball.speed = settings.preset.ballSpeed; this.#planAge = 0; }
      if (key === 'partnerDifficulty') this.#planAge = 0;
      if (key === 'playerName' && !this.#spectating) this.#players[0].setName(value || FishNames.BY_SPRITE.pip);
      if (key === 'firstPerson') this.#changeView(canvas);
      if (key === 'playerSide' && this.#phase === 'ready') {
        this.#applyPlayingSides(); this.#positionPlayers(); this.#emit('tick');
      }
    });
    this.#prepareFirstPerson(canvas);
    this.#positionWelcomeCourt();
    this.#renderer.render(this, Game.STEP);
    this.#raf = requestAnimationFrame(time => this.#frame(time));
  }
  get settings() { return this.#settings; } get ball() { return this.#ball; } get players() { return [...this.#players]; }
  get score() { return this.#score; } get rules() { return this.#rules; } get phase() { return this.#phase; }
  get paused() { return this.#paused; } get time() { return this.#time; } get input() { return this.#input; }
  get spectating() { return this.#spectating; }
  get playerLocatorAge() { return this.#time - this.#playerLocatorStartedAt; }
  get viewSign() { return this.#view.sign; }
  get phoneLayout() { return Boolean(this.#renderer.layout?.phone); }
  get firstPersonAvailable() { return Boolean(this.#firstPersonSurface && (this.#firstPersonRenderer?.available ?? true)); }
  get firstPerson() { return Boolean(!this.#spectating && this.#settings.get('firstPerson') && this.#firstPersonRenderer?.available); }
  get firstPersonReturn() {
    const player = this.#players[0];
    if (this.#phase !== 'rally' || !this.#ball.active || this.#rules.lastTeam === player.team) return null;
    const plan = this.#plannedShot === this.#ball.shotId ? this.#plans.get(player.team)?.bestReachable : null;
    const assigned = this.#rules.service ? this.#rules.receiver : plan?.chaser;
    return { contact: plan?.chaser === player.id ? { ...plan.intercept } : null,
      assigned: assigned === player.id, partnerAssigned: Number.isInteger(assigned) && assigned !== player.id };
  }
  get lastShot() { return this.#lastShot ? { ...this.#lastShot } : null; } get message() { return this.#message ? { ...this.#message } : null; }
  get rallyCall() {
    if (!['point', 'finished'].includes(this.#phase) || !this.#rules.call) return null;
    const age = this.#time - this.#callTime;
    return { ...this.#rules.call, age, remaining: Math.max(0, Game.POINT_BREAK - age), result: this.#rules.result.type };
  }
  get pointBallOpacity() {
    return this.#pointFlight ? Math.min(1, this.#pointFlight.remaining / Game.POINT_BALL_FADE) : null;
  }
  get landing() {
    if (!this.#landing) return null;
    const receivingTeam = 1 - this.#rules.lastTeam;
    const humanReceives = this.#players.some(player => player.team === receivingTeam &&
      (player.controller.kind === 'human' || player.controller.kind === 'gamepad'));
    return humanReceives ? { ...this.#landing } : null;
  }
  get stats() { return { ...this.#stats }; }
  get serveAttempt() { return this.#serveAttempt; } get serveToss() { return this.#serveToss; }
  get servePreview() {
    return this.#phase === 'serve' ? { server: this.#score.server, ...this.#servePlanner.preview(this.#ball.position) } : null;
  }
  get audioAssets() { return this.#audio.loaded; }
  get artworkAssets() { return this.#renderer.loadedImages; }
  get audioDiagnostics() { return this.#audio.diagnostics; }
  whenAudioReady() { return this.#audio.ready(); }
  on(event, listener) {
    if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
    this.#listeners.get(event).add(listener);
    return () => this.#listeners.get(event)?.delete(listener);
  }
  #emit(event, data) { this.#listeners.get(event)?.forEach(listener => listener(data)); }
  start(mode = this.#settings.get('mode')) {
    this.#applyParticipation();
    this.#resetMatch(mode);
    this.#applyPlayingSides();
    this.#setupPoint(); this.#input.enabled = !this.#spectating;
    void this.#audio.start(); this.#emit('start'); this.#emit('tick');
  }
  leave() {
    if (this.#phase === 'ready') return;
    this.#phase = 'ready'; this.#input.enabled = false; this.#audio.pause();
    this.#applyParticipation(false);
    this.#resetMatch(this.#settings.get('mode'));
    this.#accumulator = 0;
    this.#serveToss = -1; this.#renderer.resetRackets();
    this.#positionWelcomeCourt(); this.#render(0);
    this.#emit('tick'); this.#emit('leave');
  }
  #resetMatch(mode) {
    this.#score = new Scoreboard(mode); this.#rules = new RallyRules(this.#court, this.#score);
    this.#paused = false; this.#time = 0;
    this.#playerLocatorStartedAt = 0;
    this.#stats = { rallies: 0, hits: 0, bestRally: 0, rally: 0 };
    this.#serveAttempt = 1; this.#queuedServe = null; this.#message = null;
    this.#lastShot = null; this.#landing = null; this.#pointFlight = null;
  }
  pause() {
    if (this.#phase === 'ready' || this.#paused) return;
    if (this.#phase === 'serve' && this.#serveToss < 0) {
      const server = this.#players[this.#score.server];
      if (server.controller instanceof KeyboardController && this.#input.shotActive) {
        // Lock the serve before the modal takes focus and held controls reset.
        const end = this.#score.end(server.team);
        this.#queuedServe ??= this.#input.poll(0, end).shot ?? this.#input.preview(end);
      }
    }
    this.#paused = true; this.#input.enabled = false; this.#audio.pause();
    for (const player of this.#players) { player.cancelShot(); player.controller.reset(); }
    this.#emit('pause', true);
  }
  resume() {
    if (!this.#paused) return;
    this.#paused = false; this.#input.enabled = !this.#spectating; this.#audio.resume(); this.#lastFrame = 0; this.#emit('pause', false);
  }
  togglePause() { if (this.#paused) this.resume(); else this.pause(); }
  setController(playerId, controller) {
    if (!(controller instanceof PlayerController)) throw new TypeError('Use a PlayerController subclass.');
    const player = this.#players.find(p => p.id === playerId);
    if (!player) throw new RangeError('Player slot must be 0–3.');
    if (this.#spectating) {
      const previous = this.#playControllers.get(playerId);
      if (previous !== controller) previous?.dispose();
      this.#playControllers.set(playerId, controller);
      return;
    }
    player.setController(controller); this.#emit('tick');
  }
  #applyParticipation(spectating = this.#settings.get('participation') === 'watch') {
    if (spectating === this.#spectating) return;
    this.#spectating = spectating;
    if (spectating) {
      for (const player of this.#players) {
        if (player.controller.kind === 'ai') continue;
        this.#playControllers.set(player.id, player.controller);
        player.setController(new AIController(127 + player.id * 91), { disposePrevious: false });
      }
    } else {
      for (const [id, controller] of this.#playControllers) {
        const player = this.#players[id];
        if (player.controller !== controller) player.setController(controller);
      }
      this.#playControllers.clear();
    }
    this.#players[0].setName((spectating ? '' : this.#settings.get('playerName')) || FishNames.BY_SPRITE.pip);
  }
  #positionWelcomeCourt() {
    this.#applyPlayingSides(); this.#positionPlayers();
    this.#ball.place(1.1, -3.8, 1.25);
  }
  #positionPlayers() {
    this.#syncView();
    const player = this.#players[0];
    if (Math.sign(player.y) !== this.#score.end(player.team)) this.#playerLocatorStartedAt = this.#time;
    for (const player of this.#players) {
      const end = this.#score.end(player.team);
      player.place(-end * player.lane * 2.45, end * (Court.SERVICE_LINE + 1));
    }
  }
  #prepareFirstPerson(canvas) {
    if (this.#settings.get('firstPerson') && this.#firstPersonSurface && !this.#firstPersonRenderer)
      this.#firstPersonRenderer = new FirstPersonRenderer(this.#firstPersonSurface, canvas, this.#court, () => this.#changeView(canvas));
  }
  #changeView(canvas) {
    this.#prepareFirstPerson(canvas);
    this.#render(0);
    this.#emit('tick');
  }
  #syncView() {
    const player = this.#players[0];
    // Keep the completed point's view until the players actually change ends.
    const end = ['point', 'finished'].includes(this.#phase) ? Math.sign(player.y) : this.#score.end(player.team);
    if (!this.#view.update(end)) return;
    this.#input.reset({ preserveStick: true });
    for (const local of this.#players) if (local.controller.kind === 'gamepad') {
      local.cancelShot(); local.controller.reset();
    }
  }
  #applyPlayingSides() {
    const humanLane = !this.#spectating && this.#settings.get('playerSide') === 'left' ? -1 : 1;
    this.#players[0].setLane(humanLane); this.#players[1].setLane(-humanLane);
  }
  #setupPoint() {
    this.#phase = 'serve'; this.#serveAge = 0; this.#serveToss = -1;
    this.#pointFlight = null;
    this.#renderer.resetRackets();
    this.#firstPersonRenderer?.resetRackets();
    this.#positionPlayers(); this.#plans.clear(); this.#landing = null; this.#planAge = 0;
    this.#recoveries.reset();
    this.#ballRead.reset();
    this.#partnerBallRead.reset();
    const server = this.#players[this.#score.server], end = this.#score.end(server.team);
    const x = -end * (this.#score.serveRight ? 1 : -1) * 2.65;
    server.place(x, end * 8.4);
    const partner = this.#players.find(p => p.team === server.team && p.id !== server.id);
    partner.place(Court.laneCenter(partner.lane, end), end * 3.4);
    const receiver = this.#players.find(p => p.team !== server.team && p.lane === (this.#score.serveRight ? 1 : -1));
    this.#rules.beginServe(server, x, receiver.id);
    this.#servePlanner.reset(x, end, server.controller.kind === 'ai' ? 'balanced' : this.#settings.preset.assistance);
    this.#ball.place(x - Math.sign(x) * .3, end * 8.05, .85);
    this.#message = this.#serveAttempt === 2 ? { title: 'Second serve', detail: 'One more chance. Keep it diagonal.', kind: 'neutral' } : null;
    this.#stats.rally = 0;
    this.#emit('tick');
  }
  #frame(milliseconds) {
    const dt = this.#lastFrame ? Math.min((milliseconds - this.#lastFrame) / 1000, .065) : Game.STEP;
    this.#lastFrame = milliseconds;
    if (!this.#paused && this.#phase !== 'ready') {
      this.#accumulator += dt;
      while (this.#accumulator >= Game.STEP) { this.#step(Game.STEP); this.#accumulator -= Game.STEP; }
    } else this.#accumulator = 0;
    this.#render(this.#paused ? 0 : dt);
    this.#uiAge += dt;
    if (this.#uiAge >= .08) { this.#uiAge = 0; this.#emit('tick'); }
    this.#raf = requestAnimationFrame(time => this.#frame(time));
  }
  #render(dt) {
    if (this.firstPerson && this.#phase !== 'ready') {
      this.#particles.update(dt);
      this.#firstPersonRenderer.render(this, dt, this.#renderer.layout);
    } else {
      this.#firstPersonRenderer?.hide();
      this.#renderer.render(this, dt);
    }
  }
  #step(dt) {
    this.#syncView();
    this.#time += dt;
    const flight = this.#pointFlight;
    if (flight?.remaining > 0) {
      const step = Math.min(flight.remaining, dt);
      flight.outside = this.#physics.step(this.#ball, null, step, flight.outside);
      flight.remaining -= step;
    }
    if (this.#phase === 'finished') return;
    if (this.#phase === 'point') {
      this.#pointTimer -= dt;
      if (this.#pointTimer <= 0) { if (this.#next === 'point') this.#serveAttempt = 1; this.#setupPoint(); }
      return;
    }
    this.#serveAge += dt;
    const { assistance, swingBuffer, bodyHits } = this.#settings.preset;
    if (this.#phase === 'rally') {
      const readReady = this.#observeAIBall();
      this.#planAge -= dt;
      if (readReady || this.#planAge <= 0 || this.#plannedShot !== this.#ball.shotId) { this.#makePlans(); this.#planAge = .08; }
    }
    const movementView = this.firstPerson ? this.#firstPersonRenderer.movementView : null;
    for (const player of this.#players) {
      const plan = this.#plans.get(player.team);
      const ai = player.controller.kind === 'ai';
      player.update({ player, ball: this.#ball, rules: this.#rules, end: this.#score.end(player.team),
        partner: this.#players.find(other => other.team === player.team && other.id !== player.id),
        phase: this.#phase, server: this.#score.server, serveAge: this.#serveAge, serveAttempt: this.#serveAttempt, viewSign: this.#view.sign,
        movementView: player.id === 0 ? movementView : null,
        servePlacement: this.#servePlanner.placement,
        chaser: plan?.chaser, intercept: plan?.intercept, waitForBackGlass: plan?.waitForBackGlass, waitForLob: plan?.waitForLob,
        bajadaAt: plan?.bajadaAt,
        recoveryDepth: plan?.recoveryDepth, shadeX: plan?.readForPlayer?.(player).shadeX, contactManaged: true,
        difficulty: this.#difficultyFor(player) }, dt, ai ? 'balanced' : assistance, ai ? undefined : swingBuffer);
      if (player.controller.yieldingToPartner) player.cancelShot();
    }
    if (this.#phase === 'serve') { this.#serve(dt); return; }
    this.#tryReturns();
    if (this.#phase !== 'rally') return;
    const outside = this.#physics.step(this.#ball, this.#rules, dt);
    if (this.#rules.result) { this.#resolve(this.#rules.result, outside); return; }
    // A moving ball may enter racket range during this physics step. Give a
    // buffered swing its contact before checking the fish at the new position.
    this.#tryReturns();
    if (this.#phase !== 'rally') return;
    // A body touch is not a legal return. Racket contacts were resolved first.
    if (bodyHits && this.#ball.age > .22) {
      const touched = this.#players.find(player => this.#bodyCollider.touches(player, this.#ball));
      if (touched) this.#resolve(this.#rules.body(touched, this.#ball.position));
    }
  }
  #tryReturns() {
    for (const player of this.#players) {
      this.#tryHit(player);
      if (this.#phase !== 'rally') return;
    }

    const ball = this.#ball, rules = this.#rules;
    const team = 1 - rules.lastTeam, end = this.#score.end(team);
    const plan = this.#plannedShot === ball.shotId ? this.#plans.get(team) : null;
    let nearest = null, distance = Infinity;
    for (const player of this.#players) {
      if (player.team !== team || !player.controller.returnShot || player.controller.yieldingToPartner ||
        !AIController.canReturn(player, ball, rules, end, plan)) continue;
      const reach = MathUtils.distance(player, ball);
      if (reach >= distance) continue;
      nearest = player;
      distance = reach;
    }
    if (!nearest) return;
    const difficulty = this.#difficultyFor(nearest);
    const desired = nearest.controller.returnShot({ player: nearest, ball, rules, end, difficulty,
      waitForLob: plan?.waitForLob, waitForBackGlass: plan?.waitForBackGlass, bajadaAt: plan?.bajadaAt });
    if (!desired) return;
    const opponents = this.#players.filter(player => player.team !== team).map(player => ({
      x: player.x, y: player.y, velocity: player.velocity,
      maxSpeed: player.controller.kind === 'ai' ? AIProfile.forDifficulty(this.#difficultyFor(player)).maxSpeed : Player.MAX_SPEED
    }));
    const command = this.#tactics.choose(desired, { player: nearest, ball, rules, end, difficulty, opponents });
    this.#tryHit(nearest, command);
  }
  #serve(dt) {
    const server = this.#players[this.#score.server];
    if (this.#serveToss < 0) {
      const pending = this.#queuedServe ?? server.pending, aim = pending?.aim ?? server.aim;
      this.#servePlanner.update(aim.x, dt);
      this.#servePlanner.setLoft(aim.y);
      this.#servePlanner.setPower(pending?.charge ?? server.controller.charge,
        server.controller.kind === 'ai' ? 'balanced' : this.#settings.preset.assistance);
      const stance = this.#servePlanner.stance;
      server.adjustServePosition(stance.x, stance.y, dt);
      this.#ball.place(server.x - Math.sign(server.x) * .3, this.#score.end(server.team) * 8.05, .85);
      if (pending) {
        this.#queuedServe = null;
        server.consumeShot(); server.adjustServePosition(server.x, server.y, dt);
        this.#serveToss = 0; this.#message = null;
      }
    }
    if (this.#serveToss < 0) return;
    this.#serveToss += dt;
    const position = this.#ball.position;
    const t = this.#serveToss;
    const z = t <= .45 ? .85 - .817 * (t / .45) ** 2 : .033 + 3.9 * (t - .45) - 3.9 * (t - .45) ** 2;
    this.#ball.place(position.x, position.y, Math.max(.034, z));
    if (t >= .65) {
      this.#rules.beginServe(server, server.x, this.#rules.receiver);
      this.#ball.launch(this.#servePlanner.velocity(this.#ball.position), -.5);
      this.#racketContact(server, this.#score.end(server.team));
      this.#phase = 'rally'; this.#racketImpact(this.#servePlanner.charge);
      this.#stats.hits++; this.#stats.rally = 1; this.#stats.bestRally = Math.max(this.#stats.bestRally, 1);
      this.#lastShot = { name: 'Underhand serve', player: server.name, playerId: server.id, family: 'defense', quality: 1, time: this.#time };
      this.#emit('hit', this.#lastShot); this.#makePlans();
    }
  }
  #usesPartnerDifficulty(player) {
    return player.controller.kind === 'ai' && (player.id === 1 || (this.#spectating && player.team === 0));
  }
  #difficultyFor(player) {
    return this.#usesPartnerDifficulty(player) ? this.#settings.partnerDifficulty : this.#settings.preset.aiDifficulty;
  }
  #observeAIBall() {
    const readReady = this.#ballRead.observe(this.#ball, this.#settings.preset.aiDifficulty);
    const partnerReady = this.#partnerBallRead.observe(this.#ball, this.#settings.partnerDifficulty);
    return readReady || partnerReady;
  }
  #makePlans() {
    this.#landing = null;
    const sameShot = this.#plannedShot === this.#ball.shotId;
    this.#plannedShot = this.#ball.shotId;
    if (!this.#ball.active) { this.#plans.clear(); return; }

    const { assistance, aiDifficulty } = this.#settings.preset;
    const { lastTeam: hitter, bounces, service, receiver } = this.#rules;
    const receiving = 1 - hitter, end = this.#score.end(receiving);
    const defenders = this.#players.filter(player => player.team === receiving);
    const eligible = defenders.filter(player => !service || player.id === receiver);
    const path = this.#physics.predict(this.#ball, end, 3.5, bounces);
    if (assistance === 'balanced') this.#updateLanding(path, end);
    const recovery = this.#recoveries.choose(path, defenders, this.#ball, -end, service);
    this.#plans.set(hitter, { recoveryDepth: recovery?.depth });

    this.#observeAIBall();
    const playablePath = points => service ? points.filter(point => point.bounces >= 1) : points;
    const forecast = (reader, difficulty) => {
      const read = reader.forecast(this.#ball, end, bounces, this.#physics);
      return { ...read, path: playablePath(read.path), difficulty };
    };
    const read = forecast(this.#ballRead, aiDifficulty);
    const partnerDifficulty = this.#settings.partnerDifficulty;
    const partnerRead = partnerDifficulty !== aiDifficulty && defenders.some(player => this.#usesPartnerDifficulty(player))
      ? forecast(this.#partnerBallRead, partnerDifficulty) : read;
    const readForPlayer = player => this.#usesPartnerDifficulty(player) ? partnerRead : read;
    const previous = sameShot ? this.#plans.get(receiving) : null;
    const previousRead = previous?.waitForBackGlass ? readForPlayer(this.#players[previous.chaser]) : null;
    const keepGlassWait = previousRead?.readingBounce === 'bounce' ||
      (previousRead?.readingBounce === 'glass' && previousRead.path.length === 0 && previous.bajadaAt > this.#ball.age);
    const plan = keepGlassWait ? previous :
      this.#interceptions.choose(eligible, playablePath(path), this.#ball, end, readForPlayer, this.#rules.lastStroke === 'Lob');
    this.#plans.set(receiving, { ...plan, readForPlayer });
  }
  #updateLanding(path, end) {
    const bounces = this.#rules.bounces;
    const bounceIndex = path.findIndex(point => point.bounces > bounces);
    const ground = path[bounceIndex] ?? path.find(point => point.z < .16);
    if (!ground || ground.wallBeforeLanding) { this.#landing = null; return; }
    const pulse = bounceIndex >= 0 && ground.z <= Court.BALL_RADIUS && bounces === 0 && !this.#rules.service &&
      ground.y * end >= Game.DEEP_LANDING &&
      path.some((point, index) => index < bounceIndex && point.z > ShotSelector.MAX_CONTACT_HEIGHT);
    this.#landing = { ...ground, pulse };
  }
  #tryHit(player, immediate = null) {
    const pending = immediate ?? player.pending;
    if (!pending || !this.#ball.active || (!immediate && this.#ball.age < .18)) return;
    const { assistance: playerAssistance, swingBuffer } = this.#settings.preset;
    const aiDifficulty = this.#difficultyFor(player);
    const assistance = player.controller.kind === 'ai' ? 'balanced' : playerAssistance;
    const config = ShotSelector.ASSISTANCE[assistance];
    const distance = MathUtils.distance(player, this.#ball);
    if (distance > config.reach || this.#ball.z < .12) return;
    const end = this.#score.end(player.team);
    if (this.#ball.y * end < -.65) return;
    if (!immediate && (ShotSelector.sidewallStatus(player, this.#ball, this.#rules, pending, end, assistance, swingBuffer)?.wait > 0 ||
      this.#shots.shouldWaitForFinish(player, this.#ball, this.#rules, pending, end, aiDifficulty))) return;
    if (this.#ball.z > ShotSelector.contactHeightLimit(player, this.#ball, this.#rules, pending, end, 23, aiDifficulty)) return;
    // Take the context before hit() resets wall and bounce history.
    const afterGlass = this.#rules.wallRebound;
    const afterFence = this.#ball.fenceContacts > 0;
    const receiving = this.#rules.service;
    if (immediate) player.beginRacketSwing(immediate.planted);
    const shot = this.#shots.choose(player, this.#ball, this.#rules, pending, end, assistance,
      { difficulty: aiDifficulty, opponents: this.#players.filter(other => other.team !== player.team) });
    player.consumeShot();
    const result = this.#rules.hit(player, this.#ball, shot.name);
    if (result) {
      if (result.type !== 'let') this.#racketContact(player, end, receiving);
      this.#resolve(result); return;
    }
    this.#racketContact(player, end, receiving);
    this.#ball.launch(shot.velocity, shot.spin);
    if (playerAssistance === 'balanced') {
      // Prepare the display at contact. AI plans are refreshed on the next tick.
      this.#updateLanding(this.#physics.predict(this.#ball, -end, 3.5), -end);
    }
    this.#stats.hits++; this.#stats.rally++; this.#stats.bestRally = Math.max(this.#stats.bestRally, this.#stats.rally);
    this.#lastShot = { name: shot.name, player: player.name, playerId: player.id, family: shot.family, quality: shot.quality,
      contactError: shot.contactError, returnDifficulty: shot.returnDifficulty,
      finish: shot.finish ?? null, contactHeight: this.#ball.z, afterGlass, afterFence, time: this.#time };
    this.#racketImpact(shot.power, Game.#SHOT_SOUNDS[shot.name] ?? (shot.family === 'defense' ? 'defense' : 'racket'));
    this.#planAge = 0;
    this.#emit('hit', this.#lastShot);
  }
  #racketContact(player, end, receiving = false) {
    const position = this.#ball.position;
    this.#renderer.racketContact(player, position, this.#time, end, receiving);
    this.#firstPersonRenderer?.racketContact(player, position, this.#time, end, receiving);
  }
  #racketImpact(power, sound = 'racket') {
    const { x, y, z } = this.#ball.velocity;
    this.#effect('racket', this.#ball.position, Math.hypot(x, y, z), sound, power);
  }
  #effect(type, position, speed, sound = type, power) {
    if (['bounce','glass','fence','net'].includes(type)) {
      this.#planAge = 0;
      this.#ballRead.bounce(type, position.deflected);
      this.#partnerBallRead.bounce(type, position.deflected);
    }
    const pan = this.firstPerson ? this.#firstPersonRenderer.pan(position) : position.x * this.#view.sign;
    this.#audio.playImpact(sound, pan, speed, power);
    this.#renderer.impact(type, position);
    this.#particles.emit(['bounce','glass','fence'].includes(type) ? type : 'bubble', position, type === 'racket' ? 9 : type === 'bounce' ? 7 : 4);
  }
  #rallyDetail({ reason, exit }) {
    if (exit) return exit.axis === 'x' ? 'Over the side fence before a bounce' : 'Over the back wall before a bounce';
    if (reason !== RallyRules.OWN_SIDE_BOUNCE) return reason;
    const localPlayer = this.#players[0];
    const stroke = this.#rules.service ? 'serve' : 'shot';
    if (this.#spectating) return `${this.#players[this.#rules.lastPlayer].name}’s ${stroke} bounced on their side`;
    if (this.#rules.lastTeam !== localPlayer.team) return `Opponent’s ${stroke} bounced on their side`;
    const hitter = this.#rules.lastPlayer === localPlayer.id ? 'Your' : 'Your partner’s';
    return `${hitter} ${stroke} bounced on your side`;
  }
  #resolve(result, outside = false) {
    if (!result || this.#phase !== 'rally') return;
    this.#ball.stop(); this.#landing = null; this.#callTime = this.#time;
    this.#pointFlight = { remaining: outside ? Game.OUT_BALL_FLIGHT : Game.POINT_BALL_FLIGHT, outside };
    if (result.type === 'let') {
      this.#message = { title: 'Let. Play it again.', detail: result.reason, kind: 'neutral' };
      this.#next = 'serve';
    } else if (result.type === 'fault' && this.#serveAttempt === 1) {
      this.#serveAttempt = 2; this.#next = 'serve';
      this.#message = { title: 'First serve fault', detail: this.#rallyDetail(result), kind: 'neutral' };
    } else {
      const winner = result.type === 'fault' ? 1 - this.#rules.lastTeam : result.winner;
      const event = this.#score.award(winner);
      this.#stats.rallies++;
      let title = winner === 0 ? 'Reef Club takes the point.' : 'Point, Tidebreakers.';
      if (event.game) title = winner === 0 ? 'Game, Reef Club.' : 'Game, Tidebreakers.';
      if (event.set) title = winner === 0 ? 'Set, Reef Club.' : 'Set, Tidebreakers.';
      if (event.match) title = this.#spectating ? (winner === 0 ? 'Reef Club wins.' : 'Tidebreakers win.')
        : winner === 0 ? 'The reef is yours.' : 'The tide wins this time.';
      if (!event.game && !event.set && !event.match && /^Por (tres|cuatro)/.test(result.reason)) title = `${result.reason.split(' · ')[0]}!`;
      const reason = result.type === 'fault' ? 'Double fault' : result.reason;
      const detail = result.type === 'fault' ? `${reason} · ${this.#rallyDetail(result)}` : this.#rallyDetail(result);
      this.#message = { title, detail: detail + (event.changeEnds ? ' · Changing ends' : '') + (event.tieBreak ? ' · Tie-break' : ''), kind: winner === 0 ? 'win' : 'loss' };
      const wonPoint = winner === this.#players[0].team;
      this.#next = 'point'; this.#audio.play(wonPoint ? 'point' : 'point-loss', wonPoint ? -1 : 1, .75);
      this.#emit('point', { ...event, reason });
      if (event.match) { this.#phase = 'finished'; this.#input.enabled = false; this.#emit('finish'); this.#emit('tick'); return; }
    }
    this.#phase = 'point'; this.#pointTimer = Game.POINT_BREAK; this.#emit('tick');
  }
  snapshot() {
    return { phase: this.#phase, paused: this.#paused, time: this.#time, mode: this.#score.mode,
      score: { points: this.#score.points, games: this.#score.games, sets: this.#score.sets, server: this.#score.server, tieBreak: this.#score.tieBreak },
      ball: this.#ball.snapshot(), players: this.#players.map(player => player.snapshot()), stats: this.stats,
      lastShot: this.lastShot, message: this.message, serve: this.servePreview };
  }
  dispose() {
    cancelAnimationFrame(this.#raf);
    this.#unsubscribeSettings();
    for (const controller of this.#playControllers.values()) controller.dispose();
    this.#renderer.dispose();
    this.#firstPersonRenderer?.dispose();
    this.#input.dispose();
    this.#audio.dispose();
  }
}
