import MathUtils from './MathUtils.js';
import PhysicsWorld from './PhysicsWorld.js';
import BallRenderer from './BallRenderer.js';
import RallyCallRenderer from './RallyCallRenderer.js';
import ChargeIndicator from './ChargeIndicator.js';
import GameLayout from './GameLayout.js';
import ShotSelector from './ShotSelector.js';
import BackwallBoast from './BackwallBoast.js';
import RacketAnimation from './RacketAnimation.js';
import FishSprite from './FishSprite.js';

export default class Renderer {
  static PLAYER_LOCATOR_DURATION = 4;
  static LANDING_PULSE_SECONDS = .48;
  #canvas; #ctx; #camera; #particles;
  #fishSprites = new Map(['pip', 'coral', 'finn', 'pearl'].map(name => [name, new FishSprite(name)]));
  #width = 1; #height = 1; #dpr = 1;
  #decor = [];
  #sand = [];
  #ballRenderer;
  #rallyCalls;
  #time = 0;
  #observer;
  #lastGame;
  #layout;
  #rackets = new RacketAnimation();
  constructor(canvas, camera, particles) {
    this.#canvas = canvas; this.#ctx = canvas.getContext('2d', { alpha: false });
    this.#camera = camera; this.#particles = particles;
    this.#ballRenderer = new BallRenderer(camera);
    this.#rallyCalls = new RallyCallRenderer(camera);
    const random = MathUtils.seeded(493);
    for (let i = 0; i < 32; i++) {
      const side = i % 2 ? -1 : 1;
      this.#decor.push({ x: side * (7 + random() * 8), y: -15 + random() * 34, height: 0.8 + random() * 2.8, type: i % 4, phase: random() * 6.28, color: i % 3 });
    }
    for (let i = 0; i < 500; i++) this.#sand.push({ x: (random() - 0.5) * 55, y: -24 + random() * 65, r: random() * 0.055 + 0.015, a: random() * 0.15 });
    this.#observer = new ResizeObserver(() => this.#resize()); this.#observer.observe(canvas);
    this.#resize();
  }
  get loadedImages() { return [...this.#fishSprites].filter(([, sprite]) => sprite.ready).map(([name]) => name); }
  get layout() { return this.#layout; }
  impact(type, position) { this.#ballRenderer.impact(type, position); }
  resetRackets() { this.#rackets.reset(); }
  racketContact(player, position, time, end, receiving = false) {
    const facing = receiving && player.lane === 1 ? -end * this.#camera.viewSign :
      (position.x - player.x) * this.#camera.viewSign > 0 ? 1 : -1;
    this.#rackets.contact(player, position, time, facing, receiving && player.lane === -1);
  }
  #resize() {
    const width = this.#canvas.clientWidth, height = this.#canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const options = GameLayout.deviceOptions(), layout = GameLayout.measure(width, height, options);
    if (width === this.#width && height === this.#height && dpr === this.#dpr && JSON.stringify(layout) === JSON.stringify(this.#layout)) return;
    this.#layout = layout;
    this.#width = width; this.#height = height; this.#dpr = dpr;
    this.#canvas.width = Math.round(this.#width * this.#dpr); this.#canvas.height = Math.round(this.#height * this.#dpr);
    this.#camera.resize(this.#width, this.#height, options);
    if (this.#lastGame) this.render(this.#lastGame, 0);
  }
  render(game, dt) {
    this.#lastGame = game;
    this.#time += dt;
    const ctx = this.#ctx, w = this.#width, h = this.#height;
    const landing = game.phase === 'ready';
    const call = game.rallyCall, callStrength = this.#rallyCalls.strength(call);
    const pointOpacity = game.pointBallOpacity, ballOpacity = pointOpacity ?? 1;
    this.#camera.update(call?.kind === 'out' && call.position ? call.position : game.ball, dt, landing);
    this.#particles.update(dt);
    this.#ballRenderer.update(game.ball, dt, game.ball.active || pointOpacity > 0);
    ctx.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0);
    this.#ocean(ctx, w, h);
    this.#particles.drawAmbient(ctx, w, h);
    const viewSign = this.#camera.viewSign;
    const decor = this.#decor.slice().sort((a, b) => (b.y - a.y) * viewSign);
    for (const plant of decor.filter(p => p.y * viewSign > -9)) this.#plant(ctx, plant);
    this.#floor(ctx, game);
    if (ballOpacity > 0) this.#ballRenderer.drawShadow(ctx, game.ball, ballOpacity);
    // The net separates the far and near court; sort actors within each side.
    this.#enclosure(ctx, 'far');
    this.#serveAim(ctx, game);
    this.#landingMarker(ctx, game);
    const objects = game.players.map(player => ({ kind: 'fish', item: player, depth: this.#camera.project(player.x, player.y, 0).depth }));
    if (!callStrength && ballOpacity > 0) objects.push({ kind: 'ball', item: game.ball, depth: this.#camera.project(game.ball.x, game.ball.y, game.ball.z).depth });
    objects.sort((a, b) => b.depth - a.depth);
    const draw = object => {
      if (object.kind === 'fish') this.#fish(ctx, object.item, game, dt, object.item.id === call?.playerId ? callStrength : 0);
      else this.#ballRenderer.draw(ctx, game.ball, ballOpacity);
    };
    for (const object of objects) if (object.item.y * viewSign >= 0) draw(object);
    this.#net(ctx, false);
    this.#net(ctx, true);
    for (const object of objects) if (object.item.y * viewSign < 0) draw(object);
    this.#particles.drawWorld(ctx, this.#camera);
    this.#enclosure(ctx, 'near');
    for (const plant of decor.filter(p => p.y * viewSign <= -9)) this.#plant(ctx, plant);
    this.#particles.drawAmbient(ctx, w, h, true);
    const vignette = ctx.createRadialGradient(w * .52, h * .49, h * .12, w * .5, h * .5, Math.max(w, h) * .66);
    vignette.addColorStop(0, '#002d3500'); vignette.addColorStop(1, '#001e37a6'); ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h);
    // Aim text must remain readable above players, mesh and scenery.
    this.#shotAim(ctx, game);
    ChargeIndicator.draw(ctx, this.#camera, ChargeIndicator.state(game));
    this.#playerLocator(ctx, game);
    if (callStrength) {
      this.#rallyCalls.draw(ctx, call);
      if (ballOpacity > 0) this.#ballRenderer.draw(ctx, game.ball, ballOpacity);
    }
    if (ballOpacity > 0 && (callStrength || game.phase === 'rally')) {
      this.#ballRenderer.drawLocator(ctx, game.ball, this.#layout.viewport, callStrength, ballOpacity);
    }
  }
  #playerLocator(ctx, game) {
    const age = game.playerLocatorAge, duration = Renderer.PLAYER_LOCATOR_DURATION;
    if (game.phase === 'ready' || game.phase === 'finished' || age >= duration) return;
    const player = game.players.find(player => player.controller.kind === 'human');
    if (!player) return;
    const floor = this.#camera.project(player.x, player.y, .04);
    const head = this.#camera.project(player.x, player.y, 1.9);
    const pulse = (Math.sin(age * Math.PI * 2) + 1) / 2;
    const tipY = head.y - 12 - pulse * 5;
    ctx.save(); ctx.globalAlpha = Math.min(1, (duration - age) / .8);
    ctx.strokeStyle = '#e4f38c'; ctx.lineWidth = 2.5;
    ctx.fillStyle = '#e4f38118';
    ctx.beginPath(); ctx.ellipse(floor.x, floor.y, floor.scale * (.7 + pulse * .25), floor.scale * (.32 + pulse * .12), -.1, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(head.x, tipY - 36); ctx.lineTo(head.x, tipY - 12); ctx.stroke();
    ctx.fillStyle = '#e4f38c'; ctx.beginPath(); ctx.moveTo(head.x - 9, tipY - 14);
    ctx.lineTo(head.x + 9, tipY - 14); ctx.lineTo(head.x, tipY); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  #ocean(ctx, w, h) {
    const gradient = ctx.createLinearGradient(0, 0, w * .3, h);
    gradient.addColorStop(0, '#073841'); gradient.addColorStop(.38, '#145558'); gradient.addColorStop(1, '#063f49');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * .70, -h * .15, 0, w * .65, 0, h * 1.25);
    glow.addColorStop(0, '#a2d5ae30'); glow.addColorStop(1, '#a2d5ae00'); ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) {
      const x = w * (.14 + i * .17) + Math.sin(this.#time * .12 + i) * 18;
      const ray = ctx.createLinearGradient(x, 0, x - w * .22, h);
      ray.addColorStop(0, '#d1edb410'); ray.addColorStop(1, '#bdecb000'); ctx.fillStyle = ray;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + w * .035, 0); ctx.lineTo(x - w * .12, h); ctx.lineTo(x - w * .39, h); ctx.fill();
    }
    for (const dot of this.#sand) {
      const p = this.#camera.project(dot.x, dot.y, -0.4);
      ctx.fillStyle = `rgba(178,210,164,${dot.a})`; ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(.5, dot.r * p.scale), Math.max(.3, dot.r * p.scale * .4), 0, 0, Math.PI * 2); ctx.fill();
    }
    // Quiet distant shoals make the depth readable without distracting from play.
    ctx.fillStyle = '#032f3c3b';
    for (let i = 0; i < 9; i++) {
      const x = ((i * 79 + this.#time * 4) % (w + 160)) - 80, y = h * .23 + Math.sin(i * 3) * 28;
      ctx.beginPath(); ctx.ellipse(x, y, 7, 2.4, -.15, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x - 11, y - 4); ctx.lineTo(x - 11, y + 4); ctx.fill();
    }
  }
  #polygon(ctx, vertices, fill, stroke = null, width = 1) {
    ctx.beginPath(); vertices.forEach(([x, y, z = 0], i) => { const p = this.#camera.project(x, y, z); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  #line(ctx, a, b, color, width = 1) {
    const p = this.#camera.project(...a), q = this.#camera.project(...b); ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  #floor(ctx, game) {
    this.#polygon(ctx, [[-5.9,-10.9,-.2],[5.9,-10.9,-.2],[5.9,10.9,-.2],[-5.9,10.9,-.2]], '#022c36', '#3b7a7822', 9);
    this.#polygon(ctx, [[-5.6,-10.6,0],[5.6,-10.6,0],[5.6,10.6,0],[-5.6,10.6,0]], '#1c6668', '#5b9991', 1);
    this.#polygon(ctx, [[-5,-10,0],[5,-10,0],[5,10,0],[-5,10,0]], '#167d7b', '#c6e9c2cc', 1.3);
    this.#polygon(ctx, [[-5,-6.95,0],[5,-6.95,0],[5,6.95,0],[-5,6.95,0]], '#208582');
    for (const y of [-6.95,6.95]) this.#line(ctx, [-5,y,.015],[5,y,.015], '#d4edcfbd', 1.5);
    this.#line(ctx, [0,-7.15,.015],[0,7.15,.015], '#d4edcfbd', 1.3);
    // Moving caustic contours, projected on the floor rather than over the HUD.
    ctx.lineWidth = 1;
    for (let row = -10; row < 10; row += 1.7) {
      ctx.strokeStyle = `rgba(187,231,173,${.035 + Math.sin(row + this.#time * .4) * .018})`;
      ctx.beginPath();
      for (let x = -5; x <= 5; x += .25) {
        const y = MathUtils.clamp(row + Math.sin(x * 1.9 + row + this.#time * .5) * .26, -10, 10);
        const p = this.#camera.project(x, y, .02); if (x === -5) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    this.#floorText(ctx, 'DEEP COURT', 0, 8.9, .22, '#c8e5bb48');
    this.#floorText(ctx, 'THE REEF CLUB', 0, -9.1, .13, '#c8e5bb60');
  }
  #floorText(ctx, text, x, y, size, color) {
    const p = this.#camera.project(x, y, .025), right = this.#camera.project(x+1,y,.025), up = this.#camera.project(x,y+1,.025);
    ctx.save(); ctx.transform(right.x-p.x, right.y-p.y, -(up.x-p.x), -(up.y-p.y), p.x, p.y);
    ctx.fillStyle = color; ctx.font = `700 ${size}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(text, 0, 0); ctx.restore();
  }
  #enclosure(ctx, which) {
    const near = which === 'near';
    const sign = this.#camera.viewSign;
    const y = (near ? -10 : 10) * sign;
    this.#polygon(ctx, [[-5,y,0],[5,y,0],[5,y,3],[-5,y,3]], near ? '#9bd6c606' : '#8ed6cc0e', '#9bd9ce38');
    for (const x of [-5,-2.5,0,2.5,5]) {
      this.#line(ctx,[x,y,0],[x,y,4],near?'#83bfb657':'#92cfbe7a',near?1.1:2);
      if (!near) this.#line(ctx,[x,y,0],[x,y,3],'#053f4c99',4);
    }
    this.#line(ctx,[-5,y,3],[5,y,3],'#8ccfbd66',1.4);
    this.#line(ctx,[-5,y,4],[5,y,4],'#a1d8bc55',1.3);
    for (let z = 3.2; z < 4; z += .2) this.#line(ctx,[-5,y,z],[5,y,z],'#a0cfb425',.6);
    for (let x = -5; x <= 5; x += .5) this.#line(ctx,[x,y,3],[x,y,4],'#a0cfb425',.6);
    for (const x of [-5,5]) {
      const segment = (near ? [-10,-6] : [6,10]).map(y => y * sign).sort((a,b) => a-b);
      this.#polygon(ctx,[[x,segment[0],0],[x,segment[1],0],[x,segment[1],3],[x,segment[0],3]],'#b1e4d109','#9cd8c744');
      for (let sy=segment[0];sy<=segment[1];sy+=2) this.#line(ctx,[x,sy,0],[x,sy,3],near?'#9cd8c73d':'#9cd8c77a',1.3);
      this.#line(ctx,[x,segment[0],3],[x,segment[1],3],'#9cd8c75a',1.3);
      this.#polygon(ctx,[[x,segment[0],3],[x,segment[1],3],[x,segment[1],4],[x,segment[0],4]],'#0345520a','#71b7af44');
      for (let sy = segment[0]; sy <= segment[1]; sy += .5) this.#line(ctx,[x,sy,3],[x,sy,4],'#a0cfb425',.6);
      for (let z = 3.2; z < 4; z += .2) this.#line(ctx,[x,segment[0],z],[x,segment[1],z],'#a0cfb425',.6);
      this.#line(ctx,[x,segment[0] + 2,3],[x,segment[0] + 2,4],'#9cd8c73d',1.3);
      if (!near) {
        // The middle side enclosure is mesh, not glass: visible and physically distinct.
        this.#polygon(ctx,[[x,-6,0],[x,6,0],[x,6,3],[x,-6,3]],'#0345520a','#71b7af44');
        for (let sy=-6;sy<=6;sy+=.6) this.#line(ctx,[x,sy,0],[x,sy,3],'#87c6b51a',.6);
        for (let z=.4;z<=3;z+=.4) this.#line(ctx,[x,-6,z],[x,6,z],'#87c6b51a',.6);
        for (const sy of [-6,0,6]) this.#line(ctx,[x,sy,0],[x,sy,3],'#69a69f88',2);
        this.#line(ctx,[x,-6,3],[x,6,3],'#8fc9b588',2);
      }
    }
    // Soft diagonal glass reflections. Near glass stays deliberately transparent.
    for (const x of [-3.6,2]) this.#line(ctx,[x,y,.7],[x+.65,y,2.5],near?'#d6ffde0b':'#d6ffde26',4);
  }
  #net(ctx, outline) {
    if (outline) {
      this.#line(ctx,[-5,0,.92],[0,0,.88],'#e2eed7',2.4); this.#line(ctx,[0,0,.88],[5,0,.92],'#e2eed7',2.4);
      return;
    }
    this.#polygon(ctx,[[-5,0,0],[5,0,0],[5,0,.92],[0,0,.88],[-5,0,.92]],'#073f4980');
    for(let x=-5;x<=5;x+=.28) this.#line(ctx,[x,0,.03],[x,0,.88],'#a9d7bd38',.6);
    for(let z=.14;z<.89;z+=.15) this.#line(ctx,[-5,0,z],[5,0,z],'#a9d7bd38',.6);
    for(const x of [-5,5]) { this.#line(ctx,[x,0,0],[x,0,1.08],'#063b49',5); this.#line(ctx,[x,0,0],[x,0,1.08],'#adcec0',1.4); }
  }
  #landingMarker(ctx, game) {
    if (game.phase !== 'rally' || !game.ball.active || game.settings.preset.assistance !== 'balanced') return;
    const target = game.landing;
    if (!target) return;
    const emphasized = ['easy', 'medium'].includes(game.settings.get('difficulty'));
    const p = this.#camera.project(target.x, target.y, .03);
    const radius = p.scale * (emphasized ? .44 : .38);
    const duration = emphasized ? .54 : Renderer.LANDING_PULSE_SECONDS;
    const progress = game.ball.age / duration;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, .52);
    if (target.pulse && progress < 1) {
      ctx.globalAlpha = .9 * (1 - progress);
      ctx.strokeStyle = '#e0f192'; ctx.lineWidth = emphasized ? 2.7 : 2.4;
      ctx.beginPath(); ctx.arc(0, 0, radius + 3 + progress * 16, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2);
    if (emphasized) { ctx.fillStyle = '#e0f1921a'; ctx.fill(); }
    ctx.strokeStyle = emphasized ? '#e0f192cc' : '#e0f19299';
    ctx.lineWidth = emphasized ? 1.8 : 1.3;
    ctx.setLineDash([4, 5]); ctx.stroke();
    ctx.restore();
  }
  #shotAim(ctx, game) {
    if (game.phase !== 'rally') return;
    const player = game.players.find(player => player.controller.kind === 'human');
    if (!player) return;
    const pending = player.pending, end = game.score.end(player.team);
    const preview = player.controller.preview?.(end) ?? game.input.preview?.(end);
    const intent = game.input.preparing ? preview : pending?.planted ? pending : null;
    if (!intent) return;
    const { assistance, swingBuffer } = game.settings.preset;
    const sidewall = ShotSelector.sidewallStatus(player, game.ball, game.rules, intent, end, assistance, swingBuffer);
    const boast = !sidewall && BackwallBoast.power(player, game.ball, game.rules, intent, end) !== null;
    const origin = this.#camera.project(player.x, player.y, .06);
    const tip = sidewall ? this.#camera.project(sidewall.wall.x, sidewall.wall.y, .06) :
      this.#camera.project(player.x + intent.aim.x * 2, player.y + (boast ? end : -end) * 2, .06);
    const angle = Math.atan2(tip.y - origin.y, tip.x - origin.x);
    const color = { attack: '#fdbd83', neutral: '#e4f38c', defense: '#a5dbe9' }[sidewall ? sidewall.family : intent.type];
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - 10 * Math.cos(angle - .5), tip.y - 10 * Math.sin(angle - .5));
    ctx.lineTo(tip.x - 10 * Math.cos(angle + .5), tip.y - 10 * Math.sin(angle + .5)); ctx.closePath(); ctx.fill();
    const stroke = ShotSelector.stroke(player, game.ball, game.rules, intent).name.toUpperCase();
    const label = sidewall ? `SIDE GLASS · ${sidewall.trajectory.toUpperCase()}` : boast ? 'GLASS RETURN' : `${intent.type.toUpperCase()} · ${stroke}`;
    ctx.font = '700 12px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = '#022e3bf2'; ctx.strokeText(label, tip.x, tip.y - 12);
    ctx.fillText(label, tip.x, tip.y - 12);
    ctx.restore();
  }
  #serveAim(ctx, game) {
    const preview = game.servePreview;
    if (!preview || game.players[preview.server].controller.kind === 'ai') return;
    const risky = preview.overpower > 0;
    ctx.fillStyle = risky ? '#f4b08cbb' : '#e2f29b9c';
    for (let i = 2; i <= 24; i++) {
      const t = preview.flightTime * i / 24;
      const point = PhysicsWorld.trajectory(preview.start, preview.velocity, t).position;
      const p = this.#camera.project(point.x, point.y, point.z);
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.15, 0, Math.PI * 2); ctx.fill();
    }
    const target = this.#camera.project(preview.contact.x, preview.contact.y, preview.contact.z);
    ctx.save(); ctx.translate(target.x, target.y); ctx.scale(1, preview.contact.z > .1 ? 1 : .48);
    ctx.strokeStyle = risky ? '#f4b08c' : '#e3f095cc'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, target.scale * .34, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  #fish(ctx, player, game, dt, flash) {
    const p = this.#camera.project(player.x,player.y,0), scale = p.scale;
    const bob = Math.sin(player.animation*2) * Math.min(.035,player.speed*.008) * scale;
    const sprite = this.#fishSprites.get(player.sprite);
    const receiving = (game.phase === 'serve' || game.phase === 'rally') && game.rules?.service &&
      player.team !== game.rules.lastTeam;
    const receivingForehand = receiving && player.lane === 1;
    // The right-side receiver keeps its open forehand toward the net instead
    // of mirroring the whole stance as the server or ball moves across court.
    const contactPose = this.#rackets.pose(player, game.time);
    sprite?.update(player, game.ball, this.#camera.viewSign, Boolean(contactPose), dt);
    const facing = contactPose?.facing ?? (receivingForehand ? -game.score.end(player.team) * this.#camera.viewSign :
      (game.ball.x - player.x) * this.#camera.viewSign > 0 ? 1 : -1);
    const size = scale * 2.15;
    const isHuman = player.controller.kind !== 'ai';
    const serve = game.servePreview;
    const serveStance = serve?.server === player.id ? serve.placement - .5 : 0;
    const intent = player.pending ?? (player.controller.kind === 'human' ? game.input.preview?.(game.score.end(player.team)) : null);
    const shotType = intent?.type ?? (player.swing > 0 && game.lastShot?.playerId === player.id ? game.lastShot.family : null);
    const attacking = game.phase === 'rally' && shotType === 'attack';
    const receivingBackhand = contactPose?.backhand ?? (receiving && player.lane === -1);
    const bodyAngle = Math.sin(player.animation)*Math.min(.055,player.speed*.015) + serveStance * .12;
    ctx.fillStyle='#01344340'; ctx.beginPath(); ctx.ellipse(p.x,p.y+1,scale*.42,scale*.19,-.1,0,Math.PI*2);ctx.fill();
    if (isHuman) {
      ctx.strokeStyle='#e4f38c';ctx.lineWidth=1.8;ctx.beginPath();ctx.ellipse(p.x,p.y,scale*.48,scale*.23,-.1,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#e4f38c18';ctx.fill();
    }
    ctx.save();ctx.translate(p.x,p.y+bob);ctx.scale(facing,1);
    ctx.rotate(bodyAngle);
    // Racket and pectoral fin rotate together, visibly gripped by the fish's fin.
    const shoulderX = size*(receivingBackhand ? -.04 : .04), shoulderY = -size*.30;
    const swing = player.swing;
    const readyAngle = attacking ? -.65 : -.15;
    const swingArc = attacking ? -.15 : -.65;
    let angle = readyAngle + Math.sin(swing*Math.PI)*swingArc + serveStance * .35;
    let extension = 0;
    // Aim the artwork at a confirmed contact, or prepare toward a nearby ball.
    // This transform has no bearing on the simulation's reach or timing.
    const preparing = player.pending && game.rules?.lastTeam !== player.team &&
      MathUtils.distance(player, game.ball) < 1.65 && game.ball.z >= .12 && game.ball.z <= 4.2;
    const target = contactPose?.position ?? (preparing ? game.ball : null);
    if (target) {
      const q = this.#camera.project(target.x,target.y,target.z);
      const dx = (q.x-p.x)*facing, dy = q.y-p.y-bob;
      const side = receivingBackhand ? -1 : 1;
      const localX = (dx*Math.cos(bodyAngle)+dy*Math.sin(bodyAngle)-shoulderX)*side;
      const localY = -dx*Math.sin(bodyAngle)+dy*Math.cos(bodyAngle)-shoulderY;
      const weight = contactPose?.weight ?? .8;
      const x = MathUtils.lerp(Math.cos(angle)*scale*.76,localX,weight);
      const y = MathUtils.lerp(Math.sin(angle)*scale*.76,localY,weight);
      angle = Math.atan2(y,x) + (contactPose?.followThrough ?? 0);
      extension = Math.hypot(x,y)-scale*.76;
    }
    const drawFish = () => {
      ctx.save();
      if (flash) {
        ctx.shadowColor = RallyCallRenderer.CONTACT_COLOR;
        ctx.shadowBlur = 7 + flash * 12;
        ctx.filter = `brightness(${1 + flash * .95})`;
      }
      sprite?.draw(ctx,-size*.46,-size*.88,size*.84,size);
      ctx.restore();
    };
    const positionRacket = () => {
      ctx.translate(shoulderX,shoulderY);
      if (receivingBackhand) ctx.scale(-1,1);
      ctx.rotate(angle);ctx.translate(extension,0);
    };
    // A raised fin passes behind the head so overheads keep the eye visible.
    const raised = target && Math.sin(angle)*(extension+scale*.76) < -scale*.65;
    if (!raised) drawFish();
    ctx.save();positionRacket();
    ctx.strokeStyle=player.team===0?'#fdbd83':'#b4dcd8';ctx.lineWidth=scale*.11;ctx.lineCap='round';
    // The left receiver reaches across its body to hold the backhand ready,
    // while its head continues to face the incoming serve.
    ctx.beginPath();ctx.moveTo(-extension-scale*(receivingBackhand ? .5 : .05),0);ctx.lineTo(scale*.24,-scale*.02);ctx.stroke();
    if (raised) {
      ctx.restore();drawFish();ctx.save();positionRacket();
    }
    // Keep the grip exposed between the fin and the broad face. The face sits
    // beside the fish, and the compact swing leaves its eye and torso visible.
    ctx.strokeStyle='#173e45';ctx.lineWidth=scale*.085;ctx.beginPath();ctx.moveTo(scale*.22,0);ctx.lineTo(scale*.42,0);ctx.stroke();
    ctx.strokeStyle='#e7e3c5';ctx.lineWidth=scale*.025;
    for(const x of [.25,.30,.35]){ctx.beginPath();ctx.moveTo(scale*(x-.012),-scale*.027);ctx.lineTo(scale*(x+.012),scale*.027);ctx.stroke();}
    ctx.translate(scale*.76,0);ctx.rotate(Math.PI/2);
    // Keep the face open at impact, then show its edge as the swing rolls over.
    const twist = contactPose ? contactPose.weight * (1 - contactPose.weight) * 4 :
      .18 + .4 * Math.abs(sprite?.turn ?? 0) + .36 * Math.sin(swing * Math.PI);
    const faceWidth = scale * .34 * (1 - .24 * twist);
    ctx.strokeStyle='#113f48';ctx.lineWidth=Math.max(1,scale*.035);
    ctx.fillStyle = this.#racketFinish(ctx, scale, faceWidth, player.team === 0);
    ctx.beginPath();ctx.ellipse(0,0,faceWidth,scale*.40,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#124951';
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)if(x*x+y*y<8){ctx.beginPath();ctx.arc(x*faceWidth*(.11/.34),y*scale*.12,Math.max(.65,scale*.029),0,Math.PI*2);ctx.fill();}
    ctx.restore();ctx.restore();
    const label = this.#camera.project(player.x,player.y,1.95);
    ctx.font=`600 ${MathUtils.clamp(scale*.22,10,13)}px 'Trebuchet MS', sans-serif`;ctx.textAlign='center';
    ctx.fillStyle=isHuman?'#eff5b8':'#d8e9d0cc';ctx.fillText(player.name.toUpperCase()+(isHuman?' · YOU':''),label.x,label.y-3);
    if(isHuman){ctx.fillStyle='#e4f38c';ctx.beginPath();ctx.moveTo(label.x-3,label.y+2);ctx.lineTo(label.x+3,label.y+2);ctx.lineTo(label.x,label.y+6);ctx.fill();}
  }
  #racketFinish(ctx, scale, width, warm) {
    ctx.fillStyle = warm ? '#aa6949' : '#397883';
    ctx.beginPath(); ctx.ellipse(scale * .055, 0, width, scale * .4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const finish = ctx.createLinearGradient(-width, -scale * .26, width, scale * .3);
    finish.addColorStop(0, warm ? '#fff1c8' : '#e1f7dc');
    finish.addColorStop(.44, warm ? '#f2c98a' : '#a0d1cf');
    finish.addColorStop(1, warm ? '#bd8054' : '#5d9fa7');
    return finish;
  }
  #plant(ctx, plant) {
    const p=this.#camera.project(plant.x,plant.y,-.25),s=p.scale*plant.height;
    if(p.x < -150||p.x>this.#width+150||p.y>this.#height+150)return;
    ctx.save();ctx.translate(p.x,p.y);ctx.lineCap='round';
    const sway=Math.sin(this.#time*.6+plant.phase)*s*.06;
    if(plant.type<2){
      for(let i=0;i<5;i++){
        const dx=(i-2)*s*.15;
        ctx.strokeStyle=plant.color===0?'#4e8f7660':'#3b81766e';ctx.lineWidth=s*(.035+(i%2)*.018);
        ctx.beginPath();ctx.moveTo(dx*.4,0);ctx.bezierCurveTo(dx-s*.18,-s*.35,dx+s*.25+sway,-s*.65,dx+sway,-s*(.65+(i%3)*.12));ctx.stroke();
        for(let j=1;j<5;j++){const yy=-s*j*.14;ctx.fillStyle=plant.color===0?'#679d7470':'#4a90817a';ctx.beginPath();ctx.ellipse(dx+(j%2?1:-1)*s*.07+sway*j/5,yy,s*.13,s*.045,(j%2?-1:1)*.6,0,Math.PI*2);ctx.fill();}
      }
    }else{
      const color=plant.color===0?'#bb8c776b':plant.color===1?'#83a89a70':'#828c9f60';ctx.strokeStyle=color;ctx.lineWidth=s*.07;
      for(let i=0;i<4;i++){const dx=(i-1.5)*s*.18;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(dx,-s*.27,dx*1.4,-s*(.45+(i%2)*.2));ctx.stroke();
        for(let j=1;j<=3;j++){const yy=-s*j*.13;ctx.beginPath();ctx.moveTo(dx*j/3,yy);ctx.lineTo(dx*j/3+(i%2?1:-1)*s*.16,yy-s*.12);ctx.stroke();}}
    }
    ctx.fillStyle='#1b545a90';ctx.beginPath();ctx.ellipse(0,0,s*.35,s*.10,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  dispose(){this.#observer.disconnect();}
}
