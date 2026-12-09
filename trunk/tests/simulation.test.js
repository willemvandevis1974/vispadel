import test from 'node:test';
import assert from 'node:assert/strict';
import Game from '../js/Game.js';
import AIController from '../js/AIController.js';
import RemoteController from '../js/RemoteController.js';
import AudioManager from '../js/AudioManager.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import RallyRules from '../js/RallyRules.js';
import ShotSelector from '../js/ShotSelector.js';
import ChargeIndicator from '../js/ChargeIndicator.js';
import MathUtils from '../js/MathUtils.js';

// A canvas/device double lets the actual game loop run deterministically in Node.
// Physics, players, controllers, rules, and scoring are all the production classes.
import harness from './helpers/game-harness.js';

test('active opponents can serve and rally at every difficulty',t=>{
  t.mock.method(Math,'random',MathUtils.seeded(23));
  for(const [difficulty,speed] of [['easy',1],['medium',1.1],['hard',1.2],['extreme',1.3]]){
    const {game,settings,advance}=harness();settings.set('difficulty',difficulty);
    game.setController(0,new AIController(124));game.start();
    const calls=[];game.on('point',event=>calls.push(event));
    advance(45);
    assert.ok(game.stats.hits>3,JSON.stringify({speed,stats:game.stats}));
    assert.ok(calls.every(call=>call.reason!=='Serve must bounce before the return'&&call.reason!=='Wrong receiver'));
    assert.equal(game.ball.speed,speed);
    game.dispose();
  }
});

test('a low AI serve return can go toward the server or their partner according to coverage', t => {
  const floor = RallyRules.prototype.floor;
  let firstBounce;
  t.mock.method(RallyRules.prototype, 'floor', function (x, y) {
    if (!this.service && this.lastTeam === 1 && this.bounces === 0) firstBounce ??= { x, y };
    return floor.call(this, x, y);
  });
  const serverSideReturns = [];
  for (const openSide of [-1, 1]) {
    t.mock.method(Math, 'random', MathUtils.seeded(73));
    let serverSide = 0;
    for (let trial = 0; trial < 24; trial++) {
      const { game, settings, key, advance } = harness();
      try {
        settings.set('difficulty', 'hard');
        game.start();
        key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.75);
        const [server, partner] = game.players;
        const end = game.score.end(server.team), receiver = game.rules.receiver;
        game.setController(server.id, new RemoteController());
        game.setController(partner.id, new RemoteController());
        server.place(-openSide * 4.2, end * 6.7);
        partner.place(-openSide * 2.7, end * 4.7);
        let reply;
        game.on('hit', shot => { reply ??= shot; });
        firstBounce = null;
        advance(2.4);
        assert.equal(reply?.playerId, receiver);
        assert.ok(reply.quality < .72 && firstBounce?.y * end > 0);
        if (firstBounce.x > 0) serverSide++;
      } finally { game.dispose(); }
    }
    serverSideReturns.push(serverSide);
  }
  const [covered, open] = serverSideReturns;
  assert.ok(open > covered + 8 && open < 24 && covered > 0, JSON.stringify(serverSideReturns));
});

test('four AI players sustain legal rallies, return glass rebounds, and keep both teams on their own ends',()=>{
  const {game,advance}=harness();game.setController(0,new AIController(124));game.start();
  const calls=[],shotNames=new Set();game.on('point',event=>calls.push(event));game.on('hit',shot=>shotNames.add(shot.name));
  let glassReturns=0;game.on('hit',shot=>{if(shot.afterGlass)glassReturns++;});
  for(let block=0;block<6&&(game.stats.hits<=12||glassReturns<1);block++)advance(50);
  assert.ok(game.stats.hits>12,JSON.stringify({snapshot:game.snapshot(),calls}));
  assert.ok(game.stats.bestRally>=4,JSON.stringify({stats:game.stats,calls}));
  assert.ok(calls.every(call=>call.reason!=='Serve must bounce before the return'&&call.reason!=='Wrong receiver'));
  assert.ok(calls.filter(call=>call.reason==='Ball touched a fish').length<=calls.length*.2,
    'AI footwork should make body faults an occasional ending rather than the usual one.');
  for(const player of game.players){
    assert.ok(Math.abs(player.x)<5);assert.ok(Math.abs(player.y)<=10);
    assert.ok(player.y*game.score.end(player.team)>=.38);
  }
  assert.ok(shotNames.size>=3);
  assert.ok(glassReturns>=1,'AI rallies should include returns after a real glass rebound.');
  console.log('AI integration:',JSON.stringify({stats:game.stats,glassReturns,calls:calls.map(call=>call.reason),shots:[...shotNames]}));
  game.dispose();
});

test('watch mode plays an entire mixed-level arcade game without input', t => {
  t.mock.method(Math, 'random', MathUtils.seeded(23));
  const { game, settings, advance } = harness();
  settings.set('participation', 'watch');
  settings.set('difficulty', 'medium');
  settings.set('partnerDifficulty', 'hard');
  const samples = new Set(), contacts = new Set();
  const sample = AIController.prototype.sample, choose = ShotSelector.prototype.choose;
  t.mock.method(AIController.prototype, 'sample', function(context, dt) {
    assert.equal(context.difficulty, context.player.team === 0 ? 'hard' : 'medium');
    samples.add(context.player.id);
    return sample.call(this, context, dt);
  });
  t.mock.method(ShotSelector.prototype, 'choose', function(player, ball, rules, command, end, assistance, options) {
    assert.equal(options.difficulty, player.team === 0 ? 'hard' : 'medium');
    contacts.add(player.team);
    return choose.call(this, player, ball, rules, command, end, assistance, options);
  });
  try {
    game.start();
    assert.equal(game.input.enabled, false);
    assert.equal(game.ball.speed, 1.1);
    // Leave room for longer rallies when the shot mix changes.
    for (let block = 0; block < 24 && game.phase !== 'finished'; block++) advance(20);
    assert.equal(game.phase, 'finished', JSON.stringify(game.snapshot()));
    assert.deepEqual(samples, new Set([0, 1, 2, 3]));
    assert.deepEqual(contacts, new Set([0, 1]));
    assert.match(game.message.title, /^(Reef Club wins|Tidebreakers win)\.$/);
  } finally { game.dispose(); }
});

function replayOpponentReturn({ game, key, advance }, stroke, start, target, flightTime) {
  game.start();
  key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
  assert.equal(game.phase, 'rally');
  for (const player of game.players) game.setController(player.id, new RemoteController());
  const receiver = game.players[3];
  game.rules.beginServe(game.players[0], 2.5, receiver.id);
  assert.equal(game.rules.floor(-2.5, 4), null);
  game.ball.place(start.x, start.y, start.z);
  assert.equal(game.rules.hit(receiver, game.ball, stroke), null);
  game.ball.launch(PhysicsWorld.solve(start, target, flightTime));
}

test('a short opponent return that bounces on its own side names the opponent in the point message', () => {
  const fixture = harness(), { game, advance } = fixture;
  const points = [];
  game.on('point', event => {
    points.push({ team: event.team, reason: event.reason, detail: game.message.detail,
      bounceY: game.rules.call.position.y, opponentEnd: game.score.end(1) });
  });
  try {
    replayOpponentReturn(fixture, 'Chiquita', { x: 1.1, y: 1.6, z: .7 }, { x: 1.1, y: .5, z: .032 }, .45);
    advance(.6);
    assert.equal(points.length, 1, JSON.stringify(points));
    const [point] = points;
    assert.ok(point.bounceY * point.opponentEnd > 0 && Math.abs(point.bounceY) < 1);
    assert.equal(point.team, 0);
    assert.equal(point.reason, RallyRules.OWN_SIDE_BOUNCE);
    assert.equal(point.detail, 'Opponent’s shot bounced on their side');
  } finally { game.dispose(); }
});
test('AI prepares and returns a straight rebound when positioned beside the inbound path',()=>{
  for(const end of [-1,1])for(const lane of [-1,1])for(const speed of [8,9,11])for(const seed of [18,42,71]){
    const {game,advance,key,settings}=harness();settings.set('difficulty','hard');game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();
    if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
    const player=game.players[0],x=-end*lane*2;
    game.setController(0,new AIController(seed));player.setLane(lane);
    for(const other of game.players)if(other!==player){
      game.setController(other.id,new RemoteController());
      other.place(-x,game.score.end(other.team)*5);
    }
    player.place(x+Math.sign(x)*1.75,end*6.8);
    game.rules.beginServe({id:2,team:1},-x,0);game.rules.floor(x,end*5);
    game.rules.hit(player,{y:end*5});game.rules.hit({id:2,team:1},{y:-end*5});game.rules.floor(x,end*4);
    game.ball.place(x,end*5,.8);game.ball.launch({x:0,y:end*speed,z:3});
    let returned=false,crossed=false;
    game.on('hit',shot=>{
      if(shot.playerId===0){assert.equal(shot.afterGlass,true,'Let the inbound ball reach the back glass.');returned=true;}
    });
    advance(3,()=>{crossed ||= returned&&game.ball.y*end<0;});
    assert.ok(returned&&crossed,JSON.stringify({end,lane,speed,seed,returned,crossed,snapshot:game.snapshot()}));
    game.dispose();
  }
});
test('an already positioned Easy AI plays a legal ball on the first frame', () => {
  const { game, advance, key } = harness();
  try {
    game.start();
    key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
    const defender = game.players[2], hitter = game.players[0];
    defender.place(-2.72, 4);
    game.rules.beginServe(hitter, 2.5, defender.id);
    game.rules.floor(-2, 4);
    game.rules.hit(defender, { y: 4 });
    game.rules.hit(hitter, { y: -3 });
    game.ball.place(-2, 4, .9);
    game.ball.launch({ x: 0, y: 4, z: 0 });
    let reply;
    game.on('hit', shot => { if (shot.playerId === defender.id) reply = shot; });
    const now = game.time;
    advance(.05);
    assert.ok(reply && reply.time - now <= Game.STEP + 1e-8, JSON.stringify({ reply, snapshot: game.snapshot() }));
  } finally { game.dispose(); }
});
test('AI returns slow balls behind its position without abandoning the chase',()=>{
  for(const end of [-1,1])for(const side of [-1,1])for(const pace of [1,2,3])for(const seed of [18,22,26]){
    const {game,advance,key,settings}=harness();settings.set('difficulty','hard');game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
      assert.equal(game.phase,'rally');game.ball.stop();
      if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
      const player=game.players[0],partner=game.players[1],lane=-end*side;
      game.setController(0,new AIController(seed));player.setLane(lane);partner.setLane(-lane);
      player.place(side*2.72,end*3.6);partner.place(-side*2.35,end*3.6);
      for(const opponent of game.players.filter(other=>other.team===1))opponent.place(opponent.x,-end*6.5);
      game.rules.beginServe({id:2,team:1},2.5,0);game.rules.floor(-2,end*5);
      game.rules.hit(player,{y:end*5});game.rules.hit({id:2,team:1},{y:-end*5});
      game.ball.place(side*2,end*5.1,1.3);game.ball.launch({x:0,y:end*pace,z:4});
      game.ball.advance(game.ball.position,game.ball.velocity,.5);
      const returns=[];game.on('hit',shot=>{if(shot.playerId===0||shot.playerId===1)returns.push(shot);});
      advance(1.65);
      assert.ok(returns.length>0,JSON.stringify({end,side,pace,seed,snapshot:game.snapshot()}));
      assert.equal(returns[0].playerId,0,'The original chaser gets back into position for the return.');
    }finally{game.dispose();}
  }
});
test('advancing AI returns routine soft bounces passing beside it at both ends and lanes',()=>{
  for(const end of [-1,1])for(const side of [-1,1])for(const pace of [4,6,7])for(const height of [.4,1.3])for(const seed of [18,22,26]){
    const {game,advance,key,settings}=harness();settings.set('difficulty','hard');game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
      assert.equal(game.phase,'rally');game.ball.stop();
      if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
      const player=game.players[0],partner=game.players[1],lane=-end*side;
      game.setController(0,new AIController(seed));game.setController(1,new AIController(seed+100));
      player.setLane(lane);partner.setLane(-lane);
      player.place(side*2.72,end*5.2);partner.place(-side*2.35,end*5.2);
      for(const opponent of game.players.slice(2)){
        game.setController(opponent.id,new RemoteController());opponent.place(opponent.x,-end*7);
      }
      game.rules.beginServe({id:2,team:1},-side*2.5,0);game.rules.floor(side*2,end*5);
      game.rules.hit(player,{y:end*5});
      game.ball.place(side*2,-end*3,2);game.ball.launch({x:0,y:-end,z:0});advance(.25);
      assert.ok(player.velocity.y*end<-3,'The fish must already be running toward the net.');
      game.rules.hit({id:2,team:1},{y:-end*3});
      game.ball.place(side*2,end*4.2,height);game.ball.launch({x:0,y:end*pace,z:-1});
      game.ball.advance(game.ball.position,game.ball.velocity,.4);
      const returns=[];game.on('hit',shot=>{if(shot.playerId<2)returns.push(shot);});
      advance(1.5);
      assert.ok(returns.length>0,JSON.stringify({end,side,pace,height,seed,snapshot:game.snapshot()}));
      assert.equal(returns[0].playerId,0,'The nearby advancing fish takes the playable ball.');
    }finally{game.dispose();}
  }
});
test('advancing AI returns ordinary paced forehands and backhands without a random cooldown',()=>{
  for(const end of [-1,1])for(const side of [-1,1])for(const offset of [-.9,.9]){
    for(const pace of [8,9,10])for(const seed of [18,22,26]){
      const {game,advance,key,settings}=harness();settings.set('difficulty','hard');game.start();
      try{
        key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
        assert.equal(game.phase,'rally');game.ball.stop();
        if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
        const player=game.players[0];game.setController(0,new AIController(seed));player.setLane(-end*side);
        player.place(side*2.35,end*5.2);
        for(const other of game.players.slice(1)){
          game.setController(other.id,new RemoteController());other.place(-side*3,game.score.end(other.team)*7);
        }
        game.rules.beginServe({id:2,team:1},-side*2.5,0);game.rules.floor(side*2,end*5);
        game.rules.hit(player,{y:end*5});
        game.ball.place(side*2,-end*3,2);game.ball.launch({x:0,y:-end,z:0});advance(.25);
        assert.ok(player.velocity.y*end<-3,'Start with the AI running toward the net.');
        game.rules.hit({id:2,team:1},{y:-end*3});
        game.ball.place(side*2.35+offset,end*3.8,.4);game.ball.launch({x:0,y:end*pace,z:-1});
        game.ball.advance(game.ball.position,game.ball.velocity,.3);
        let returned=false,crossed=false;
        game.on('hit',shot=>{if(shot.playerId===0)returned=true;});
        advance(1.5,()=>{crossed ||= returned&&game.ball.y*end<0;});
        assert.ok(returned&&crossed,JSON.stringify({end,side,offset,pace,seed,returned,crossed,snapshot:game.snapshot()}));
      }finally{game.dispose();}
    }
  }
});
test('pause freezes game time and restart clears a running match',()=>{
  const {game,advance}=harness();game.setController(0,new AIController(124));game.start('match');advance(8);
  const snapshot=game.snapshot();game.pause();advance(3);assert.equal(game.time,snapshot.time);assert.deepEqual(game.ball.snapshot(),snapshot.ball);
  game.resume();advance(.3);assert.ok(game.time>snapshot.time);
  game.start('arcade');assert.equal(game.phase,'serve');assert.deepEqual(game.score.points,[0,0]);assert.equal(game.stats.hits,0);game.dispose();
});
test('switching difficulty reaches the next real AI contacts without restarting the match',t=>{
  t.mock.method(Math,'random',MathUtils.seeded(23));
  const choose=ShotSelector.prototype.choose,contacts=[];
  let game;
  try{
    ShotSelector.prototype.choose=function(...args){
      const result=choose.apply(this,args);
      if(args[0].controller.kind==='ai')contacts.push({difficulty:args[6]?.difficulty,target:result.target});
      return result;
    };
    const session=harness();game=session.game;game.setController(0,new AIController(124));game.start('match');
    const score=game.score;
    for(const difficulty of ['medium','easy','hard','extreme']){
      session.settings.set('difficulty',difficulty);const before=contacts.length;
      session.advance(20);
      assert.ok(contacts.length>before,JSON.stringify({difficulty,snapshot:game.snapshot()}));
      assert.ok(contacts.slice(before).every(contact=>contact.difficulty===difficulty));
      assert.equal(game.score,score);
    }
  }finally{ShotSelector.prototype.choose=choose;game?.dispose();}
});
test('near-side view follows real changes of ends between points in Arcade and Match',()=>{
  for(const mode of ['arcade','match']){
    const {game,key,advance}=harness();game.start(mode);
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    for(let i=0;i<(mode==='arcade'?5:3);i++)game.score.award(0);
    const y=game.players[0].y;
    game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,5);
    game.ball.place(-2,5,.04);game.ball.launch({x:0,y:0,z:-1});advance(.05);
    assert.equal(game.phase,'point');assert.equal(game.score.end(0),1);
    assert.equal(game.viewSign,1);assert.equal(game.players[0].y,y,'The completed point keeps its view.');
    for(let i=0;i<100&&game.phase==='point';i++)advance(.05);
    assert.equal(game.phase,'serve');assert.equal(game.viewSign,-1);
    assert.ok(game.players[0].y>0&&game.players[0].y*game.viewSign<0);
    game.dispose();
  }
});
test('desktop and phone views both keep the human near after changing ends',()=>{
  for(const touch of [false,true]){
    const {game,key,advance}=harness({width:390,height:844,touch});
    game.start();key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();
    assert.equal(game.phoneLayout,touch);
    for(let i=0;i<6;i++)game.score.award(i%2);
    for(const player of game.players)player.place(player.lane*2.35,game.score.end(player.team)*7);
    advance(.05);
    assert.equal(game.score.end(0),1);assert.equal(game.viewSign,-1);
    assert.ok(game.players[0].y*game.viewSign<0);
    key('keydown','Space');key('keydown','ArrowUp');advance(.1);
    assert.equal(game.input.preview(1).type,'attack');game.dispose();
  }
});
test('near view keeps keyboard movement and shot aim screen-relative after changing ends',()=>{
  const {game,key,advance}=harness();game.start();
  key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.place(0,0,4);
  for(let i=0;i<6;i++)game.score.award(i%2);
  for(const player of game.players)player.place(player.lane*2.35,game.score.end(player.team)*7);
  advance(.05);assert.equal(game.viewSign,-1);
  const player=game.players[0],before={x:player.x,y:player.y};
  key('keydown','ArrowUp');key('keydown','ArrowRight');advance(.2);
  assert.ok(player.y<before.y&&player.x<before.x);
  key('keydown','Space');advance(.2);assert.equal(game.input.preview(1).type,'attack');
  key('keyup','Space');advance(.05);assert.ok(player.pending?.aim.x<0&&player.pending?.aim.y<0);
  game.dispose();
});
test('player locator restarts when players actually change ends, freezes on pause and resets for a new game',()=>{
  const {game,advance,key}=harness();game.start();
  for(const player of game.players)if(player.id!==0)game.setController(player.id,new RemoteController());
  assert.equal(game.playerLocatorAge,0);advance(5);assert.ok(game.playerLocatorAge>4);
  key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
  assert.equal(game.phase,'rally');game.ball.stop();
  for(let i=0;i<5;i++)game.score.award(i%2);
  game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,5);
  game.rules.hit({id:2,team:1},{y:5});
  game.ball.place(0,5,.04);game.ball.launch({x:0,y:0,z:-1});advance(.05);
  assert.equal(game.phase,'point');assert.equal(game.score.end(0),1);
  assert.ok(game.players[0].y<0);assert.ok(game.playerLocatorAge>4,'Do not indicate the old end during the point announcement.');
  advance(2.4);assert.equal(game.phase,'serve');assert.ok(game.players[0].y>0);
  assert.ok(game.playerLocatorAge>=0&&game.playerLocatorAge<.2);
  const age=game.playerLocatorAge;game.pause();advance(2);assert.equal(game.playerLocatorAge,age);
  game.resume();advance(5);assert.ok(game.playerLocatorAge>4);
  game.start();assert.equal(game.playerLocatorAge,0);game.dispose();
});
test('each fish keeps its sprite name, with the player name carried over to a new game', () => {
  const { game, settings } = harness();
  const roster = () => game.players.map(player => [player.sprite, player.name]);
  const defaults = [['pip', 'Pip'], ['coral', 'Coral'], ['finn', 'Finn'], ['pearl', 'Pearl']];
  try {
    assert.deepEqual(roster(), defaults);
    game.start();
    assert.deepEqual(roster(), defaults);
    settings.set('playerName', 'Willem');
    const renamed = [['pip', 'Willem'], ...defaults.slice(1)];
    assert.deepEqual(roster(), renamed);
    game.start();
    assert.deepEqual(roster(), renamed);
    settings.set('playerName', '');
    assert.deepEqual(roster(), defaults);
  } finally { game.dispose(); }
});
test('arcade runs through to a finished result, then can be restarted',t=>{
  // Mesh kicks use Math.random in live play. Seed them as well as the AI so
  // this full-game lifecycle check has a reproducible rally sequence.
  t.mock.method(Math,'random',MathUtils.seeded(23));
  const {game,advance}=harness();game.setController(0,new AIController(124));game.start();
  const servers=new Set(),ends=new Set();
  // Play the serve and return, then end each rally with an explicit net-touch
  // fault. Lifecycle checks must not depend on AI mistakes ending long rallies.
  for(let point=0;point<11&&game.phase!=='finished';point++){
    while(game.time<120&&(game.phase!=='rally'||game.rules.service))advance(.05);
    assert.equal(game.phase,'rally',JSON.stringify(game.snapshot()));assert.equal(game.rules.service,false);
    servers.add(game.score.server);ends.add(game.score.end(0));
    game.rules.netTouch(game.players[2]);advance(.05);
    assert.ok(['point','finished'].includes(game.phase));
  }
  assert.equal(game.phase,'finished',JSON.stringify(game.snapshot()));
  assert.equal(game.score.winner,0);assert.deepEqual(game.score.points,[11,0]);
  assert.ok(servers.size>=2,'Service rotates during a complete game.');assert.equal(ends.size,2,'Teams change ends during the game.');
  const points=game.score.points;advance(2);assert.deepEqual(game.score.points,points);
  game.start('match');assert.equal(game.phase,'serve');assert.equal(game.score.mode,'match');assert.deepEqual(game.score.points,[0,0]);game.dispose();
});
test('choosing left swaps the pair’s lanes and fixes the receiver order for the new game',()=>{
  const {game,settings}=harness();settings.set('playerSide','left');
  assert.equal(game.players[0].lane,-1);assert.ok(game.players[0].x<0);
  assert.equal(game.players[1].lane,1);assert.ok(game.players[1].x>0);
  game.start();assert.equal(game.players[0].lane,-1);assert.ok(game.players[1].x>0);
  settings.set('playerSide','right');assert.equal(game.players[0].lane,-1,'An in-progress match must keep its receive order.');
  game.start();assert.equal(game.players[0].lane,1);assert.equal(game.players[1].lane,-1);game.dispose();
});
test('AI partners keep their lane and servers recover after alternating service boxes',()=>{
  const {game,settings,advance}=harness();settings.set('playerSide','left');
  game.setController(0,new AIController(124));game.start();
  let lastServe=0;const recovered=new Set(),boxes=new Set();
  game.on('hit',shot=>{if(shot.name==='Underhand serve'){lastServe=game.time;boxes.add(game.score.serveRight);}});
  for(let step=0;step<1200&&(recovered.size<2||boxes.size<2);step++)advance(.05,()=>{
    if(game.phase!=='rally')return;
    for(const player of game.players){
      if(player.id===game.score.server&&game.time-lastServe<2.4)continue;
      const sign=-game.score.end(player.team)*player.lane;
      assert.ok(player.x*sign>=-.03,JSON.stringify({player:player.snapshot(),snapshot:game.snapshot()}));
      if(player.id===game.score.server)recovered.add(player.id);
    }
    // Let the server recover, then rotate service with an explicit fault.
    // Successful AI returns can otherwise keep the first rally alive throughout this check.
    if(game.time-lastServe>4&&!game.rules.result)game.rules.netTouch(game.players[2]);
  });
  assert.ok(recovered.size>=2&&boxes.size===2,JSON.stringify({recovered:[...recovered],boxes:[...boxes],snapshot:game.snapshot()}));game.dispose();
});
test('a running backward tap stops immediately and returns a weak ball through own glass at both ends',()=>{
  for(const end of [-1,1])for(const assistance of ['precise','balanced']){
    const {game,advance,key,settings}=harness();settings.set('difficulty',assistance==='precise'?'extreme':'easy');game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();
    if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
    const player=game.players[0];
    for(const other of game.players)if(other!==player){
      game.setController(other.id,new RemoteController());other.place(3,game.score.end(other.team)*5);
    }
    player.place(0,end*7.5);advance(.05);
    const backward=end*game.viewSign>0?'KeyW':'KeyS';
    key('keydown',backward);advance(.25);assert.ok(player.velocity.y*end>3);
    const planted={x:player.x,y:player.y};
    game.rules.beginServe({id:2,team:1},-.5,0);game.rules.floor(.5,end*6);
    // Keep the moving ball inside precise racket reach at release, one frame later.
    game.ball.place(.42,player.y+end*.8,.5);game.ball.launch({x:0,y:end*3,z:1});
    game.ball.advance(game.ball.position,game.ball.velocity,.3);
    let wallShot=false,crossed=false,glass=false;
    game.on('hit',shot=>{
      if(shot.playerId===0){assert.equal(shot.name,'Contrapared');assert.equal(shot.afterGlass,false);wallShot=true;}
    });
    key('keydown','Space');advance(.05);
    assert.equal(player.speed,0);assert.deepEqual({x:player.x,y:player.y},planted);
    const play=AudioManager.prototype.play,sounds=[];
    AudioManager.prototype.play=name=>sounds.push(name);
    try { key('keyup','Space');advance(.05);key('keyup',backward); }
    finally { AudioManager.prototype.play=play; }
    assert.deepEqual(sounds.filter(name=>['boast','racket','defense'].includes(name)),['boast'],'A confirmed boast plays its distinct contact sound exactly once.');
    assert.ok(wallShot,JSON.stringify({end,assistance,snapshot:game.snapshot()}));
    advance(2,()=>{
      if(game.rules.lastTeam===0){glass ||= game.rules.glassContacts>0;crossed ||= game.ball.y*end<0;}
    });
    assert.ok(glass&&crossed,JSON.stringify({end,assistance,glass,crossed,snapshot:game.snapshot()}));game.dispose();
  }
});
test('sidewall boasts use real Space aiming, preview and distinct sound with active defenders at either end',()=>{
  for(const end of [-1,1])for(const side of [-1,1]){
    for(const assistance of ['precise','balanced'])for(const [type,trajectory] of [['attack','Flat'],['neutral','Neutral'],['defense','Lob']]){
      const {game,advance,key,settings}=harness();settings.set('difficulty',assistance==='precise'?'extreme':'easy');game.start();
      try{
        key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);assert.equal(game.phase,'rally');game.ball.stop();
        if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
        const player=game.players[0];game.setController(1,new RemoteController());
        player.place(side*4,end*8);game.players[1].place(-side*3,end*5);
        game.players[2].place(-2.3,-end*5.5);game.players[3].place(2.3,-end*5.5);advance(.05);
        const sign=game.viewSign,sideKey=side*sign>0?'ArrowRight':'ArrowLeft';
        const direction=type==='neutral'?0:(type==='attack'?-end:end)*sign;
        const depthKey=direction>0?'ArrowUp':'ArrowDown';
        key('keydown','Space');key('keydown',sideKey);if(direction)key('keydown',depthKey);advance(.6);
        assert.equal(player.speed,0);
        game.rules.beginServe({id:2,team:1},-side*2,0);game.rules.floor(side*2,end*5);
        game.ball.place(side*4.7,player.y,1.1);game.ball.launch({x:0,y:0,z:0});game.ball.advance(game.ball.position,game.ball.velocity,.3);
        const indicator=ChargeIndicator.state(game);
        assert.equal(indicator.label,'SIDE GLASS');assert.equal(indicator.type,type);assert.ok(indicator.hint.startsWith(trajectory));
        assert.equal(indicator.ready,false);assert.equal(indicator.finishReady,false);
        let hit=null;game.on('hit',shot=>{if(shot.playerId===0)hit=shot;});
        const play=AudioManager.prototype.play,sounds=[];
        AudioManager.prototype.play=name=>sounds.push(name);
        try{key('keyup','Space');advance(.05);}
        finally{AudioManager.prototype.play=play;}
        key('keyup',sideKey);if(direction)key('keyup',depthKey);
        const diagnostic=()=>JSON.stringify({end,side,assistance,type,snapshot:game.snapshot()});
        assert.equal(hit?.name,'Sidewall boast',diagnostic());assert.equal(hit.family,type);
        assert.deepEqual(sounds.filter(name=>['sidewall-boast','boast','racket','defense','smash'].includes(name)),['sidewall-boast']);
        let glass=game.rules.glassContacts>0,crossed=false;
        advance(2,()=>{if(game.rules.lastTeam===0){glass ||= game.rules.glassContacts>0;crossed ||= game.ball.y*end<0;}});
        assert.ok(glass&&crossed,diagnostic());
        assert.equal(game.players[2].controller.kind,'ai');assert.equal(game.players[3].controller.kind,'ai');
      }finally{game.dispose();}
    }
  }
});
test('the sidewall cue and early Space releases use the timing window for each difficulty',()=>{
  for(const end of [-1,1])for(const side of [-1,1]){
    for(const [difficulty,early] of [['extreme',.05],['hard',.09],['medium',.13],['easy',.17]])for(const type of ['attack','neutral','defense']){
      const {game,advance,key,settings}=harness();settings.set('difficulty',difficulty);game.start();
      try{
        key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
        if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
        const player=game.players[0];game.setController(1,new RemoteController());
        player.place(side*3.8,end*8.2);game.players[1].place(-side*3,end*5);advance(.05);
        game.rules.beginServe({id:2,team:1},-side*2,0);game.rules.floor(side*2,end*5);
        const charge=.6;
        const start={x:side*.8,y:end*6.4,z:1.3},entry={x:side*4.4,y:player.y,z:1};
        game.ball.place(start.x,start.y,start.z);game.ball.launch(PhysicsWorld.solve(start,entry,(charge+early)*game.ball.speed));
        const sign=game.viewSign,sideKey=side*sign>0?'ArrowRight':'ArrowLeft';
        const direction=type==='neutral'?0:(type==='attack'?-end:end)*sign,depthKey=direction>0?'ArrowUp':'ArrowDown';
        key('keydown','Space');key('keydown',sideKey);if(direction)key('keydown',depthKey);advance(.55);
        assert.notEqual(ChargeIndicator.state(game).label,'SIDE GLASS',`${difficulty}: contact is outside the window.`);
        advance(.05);
        assert.ok(Math.abs(game.ball.x)<4.4,'Release happens before eligibility, while the ball is moving.');
        assert.ok(Math.hypot(game.ball.x-player.x,game.ball.y-player.y)<1.1,'The ordinary shot could already make contact.');
        assert.equal(ChargeIndicator.state(game).label,'SIDE GLASS','The cue appears in time for an early release.');
        const hits=[];game.on('hit',shot=>{if(shot.playerId===0)hits.push({...shot,contact:game.ball.position});});
        key('keyup','Space');key('keyup',sideKey);if(direction)key('keyup',depthKey);advance(.25);
        const diagnostic=JSON.stringify({end,side,difficulty,type,hits,snapshot:game.snapshot()});
        assert.equal(hits.length,1,diagnostic);assert.equal(hits[0].name,'Sidewall boast',diagnostic);
        assert.equal(hits[0].family,type,diagnostic);assert.ok(Math.abs(hits[0].contact.x)>=4.4,diagnostic);
      }finally{game.dispose();}
    }
  }
});
test('early rally swings connect only within the selected difficulty window', () => {
  for (const [difficulty, window] of [['easy', .20], ['medium', .16], ['hard', .12], ['extreme', .08]]) {
    for (const [arrival, connects] of [[window - .02, true], [window + .02, false]]) {
      const { game, settings, advance, key } = harness();
      try {
        settings.set('difficulty', difficulty);
        game.start();
        key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
        assert.equal(game.phase, 'rally');
        game.ball.stop();
        const [player, partner] = game.players;
        game.setController(partner.id, new RemoteController());
        player.place(0, -7); partner.place(-3, -5);
        game.rules.beginServe({ id: 2, team: 1 }, -2.5, 0); game.rules.floor(2, -5);
        key('keydown', 'Space'); advance(.15);
        const reach = difficulty === 'extreme' ? 1.1 : 1.42;
        const start = { x: 2.2, y: player.y, z: 1.1 }, contact = { ...start, x: reach };
        game.ball.place(start.x, start.y, start.z);
        game.ball.launch(PhysicsWorld.solve(start, contact, arrival * game.ball.speed));
        game.ball.advance(game.ball.position, game.ball.velocity, .3);
        const hits = [];
        game.on('hit', shot => hits.push(shot.playerId));
        key('keyup', 'Space'); advance(.25);
        assert.equal(hits.includes(player.id), connects, `${difficulty}: ball reached racket range after ${arrival} seconds`);
      } finally { game.dispose(); }
    }
  }
});
test('directional Space produces the selected strokes through the real game loop at both ends',()=>{
  for(const end of [-1,1])for(const [direction,name,family] of [
    [0,'Bandeja','neutral'],[-end,'Smash','attack'],
    [end,'Lob','defense']
  ]){
    const {game,advance,key}=harness();game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);assert.equal(game.phase,'rally');
    game.ball.stop();
    if(end===1){
      for(let i=0;i<6;i++)game.score.award(i%2);
      advance(.05);
    }
    assert.equal(game.score.end(0),end);
    for(const player of game.players)player.place(player.id===0?0:(player.lane*2.5),game.score.end(player.team)*(player.id===0?5:8.5));
    const player=game.players[0],before=player.y;
    const arrow=direction*end<0?'ArrowUp':'ArrowDown';
    if(direction)key('keydown',arrow);key('keydown','Space');advance(.6);
    assert.equal(player.y,before,'Space preparation must freeze movement.');
    game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(.72,end*5);
    game.ball.place(player.x+.72,player.y,2.5);game.ball.launch({x:0,y:0,z:0});
    let hit=null;game.on('hit',shot=>{if(shot.playerId===0)hit=shot;});
    const play=AudioManager.prototype.play,sounds=[];
    AudioManager.prototype.play=name=>sounds.push(name);
    try { key('keyup','Space');advance(.25);if(direction)key('keyup',arrow); }
    finally { AudioManager.prototype.play=play; }
    assert.deepEqual(sounds.filter(sound=>['racket','defense','smash','boast','sidewall-boast'].includes(sound)),
      [name === 'Smash' ? 'smash' : family === 'defense' ? 'defense' : 'racket']);
    assert.equal(hit?.name,name,JSON.stringify({end,direction,snapshot:game.snapshot()}));assert.equal(hit.family,family);
    game.dispose();
  }
});
test('a short diagonal Space hold sends midcourt Rulos off the sweet spot past active easy defenders to the fence',t=>{
  t.mock.method(Math,'random',MathUtils.seeded(23));
  let tracking=null;
  t.mock.method(AudioManager.prototype,'play',name=>{
    if(tracking?.human&&!tracking.replied&&name==='fence')tracking.fence=true;
  });
  const totals={shots:0,fence:0,returns:0,winners:0};
  for(const end of [-1,1])for(const side of [-1,1]){
    const {game,advance,key}=harness();game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
      if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
      game.setController(1,new RemoteController());
      const player=game.players[0];player.place(-side*2,end*5);game.players[1].place(side*3,end*8);
      for(const opponent of game.players.slice(2))opponent.place(opponent.lane*2,-end*7);
      advance(.05); // Let a changed court view reset input before the new gesture.
      game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
      game.rules.hit({id:2,team:1},{y:-end*5},'Lob');
      const start={x:player.x+side*1.05,y:end*3.5,z:3.1},contact={x:start.x,y:player.y,z:2.5};
      game.ball.place(start.x,start.y,start.z);game.ball.launch(PhysicsWorld.solve(start,contact,.3));
      const sign=game.viewSign,forward=(-end*sign)>0?'ArrowUp':'ArrowDown',sideways=(side*sign)>0?'ArrowRight':'ArrowLeft';
      let human=null,reply=null,point=null;
      tracking={human:false,fence:false,replied:false};
      game.on('hit',shot=>{
        if(shot.playerId===0){human={...shot,velocity:game.ball.velocity};tracking.human=true;}
        else if(shot.playerId>=2&&!reply){reply=shot;tracking.replied=true;}
      });
      game.on('point',result=>{point=result;});
      key('keydown','Space');key('keydown',forward);key('keydown',sideways);advance(.3);
      assert.equal(player.y,end*5);assert.equal(player.speed,0);
      assert.equal(ChargeIndicator.state(game)?.ruloReady,true,JSON.stringify({end,side,point,snapshot:game.snapshot()}));
      key('keyup','Space');key('keyup',forward);key('keyup',sideways);advance(.05);
      const diagnostic=()=>JSON.stringify({end,side,human,reply,point,snapshot:game.snapshot()});
      assert.equal(human?.name,'Rulo',diagnostic());assert.equal(human.family,'attack');
      assert.ok(human.contactHeight>=ShotSelector.HIGH_CONTACT,diagnostic());
      assert.ok(human.velocity.x*side>0&&human.velocity.y*end<0,diagnostic());
      for(let i=0;i<80&&!reply&&!point;i++)advance(.05);
      assert.ok(reply||point?.team===0,diagnostic());
      totals.shots++;if(tracking.fence)totals.fence++;
      if(reply)totals.returns++;else totals.winners++;
      assert.equal(game.players[2].controller.kind,'ai');assert.equal(game.players[3].controller.kind,'ai');
    }finally{game.dispose();}
  }
  assert.ok(totals.fence>=totals.shots/2,JSON.stringify(totals));
  assert.ok(totals.returns>0,'A Rulo should still allow a defending return.');
});
test('keyboard smashes force weaker replies than softer overheads against active defenders',()=>{
  const totals={soft:{quality:0,returns:0,weak:0,winners:0},smash:{quality:0,returns:0,weak:0,winners:0}};
  for(const end of [-1,1])for(let seed=1;seed<=12;seed++)for(const type of ['soft','smash']){
    const {game,advance,key,settings}=harness();settings.set('difficulty','hard');game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
      if(end===1){
        for(let i=0;i<6;i++)game.score.award(i%2);
        advance(.05);
      }
      game.setController(1,new RemoteController());
      for(const opponent of game.players.slice(2)){
        game.setController(opponent.id,new AIController(seed*31+opponent.id));
        opponent.place(end*opponent.lane*1,-end*3.6);
      }
      game.players[0].place(0,end*2.7);game.players[1].place(-3,end*8.5);
      if(type==='smash')key('keydown','ArrowUp');
      key('keydown','Space');advance(.6);
      game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
      game.rules.hit({id:2,team:1},{y:-end*5});
      game.ball.place(.72,end*2.7,2.5);game.ball.launch({x:0,y:0,z:0});
      game.ball.advance(game.ball.position,game.ball.velocity,.2);
      let human=null,reply=null,point=null;
      game.on('hit',shot=>{if(shot.playerId===0)human=shot;else if(shot.playerId>=2&&!reply)reply=shot;});
      game.on('point',result=>{point=result;});
      key('keyup','Space');
      for(let i=0;i<60&&!reply&&!point;i++)advance(.05);
      assert.equal(human?.name,type==='smash'?'Smash':'Bandeja');
      if(reply){
        totals[type].quality+=reply.quality;totals[type].returns++;
        if(reply.quality<.6)totals[type].weak++;
      }
      else {assert.equal(point?.winner,0,JSON.stringify({end,seed,type,snapshot:game.snapshot()}));totals[type].winners++;}
    }finally{game.dispose();}
  }
  const diagnostic=JSON.stringify(totals);
  assert.ok(totals.soft.returns>12&&totals.smash.returns>0,diagnostic);
  assert.ok(totals.soft.quality/totals.soft.returns-totals.smash.quality/totals.smash.returns>.04,diagnostic);
  assert.ok(totals.smash.quality/totals.smash.returns<.6&&totals.smash.weak+totals.smash.winners>=18,diagnostic);
  console.log('Pressure against active defenders:',diagnostic);
});
test('the running game makes both opponents retreat after a short high ball and advance after a low short ball',()=>{
  for(const end of [-1,1])for(const high of [false,true]){
    const {game,advance,key}=harness();game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
      if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
      game.setController(0,new RemoteController());game.setController(1,new RemoteController());
      game.players[0].place(1,end*3);game.players[1].place(-2.35,end*6.5);
      for(const opponent of game.players.slice(2))opponent.place(end*opponent.lane*2.35,-end*5);
      game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
      game.rules.hit({id:2,team:1},{y:-end*6});
      const start={x:1,y:-end*6,z:.8},target={x:1,y:end*4,z:.033};
      game.ball.place(start.x,start.y,start.z);game.ball.launch(PhysicsWorld.solve(start,target,high?2.45:1.1));
      advance(.5);
      for(const opponent of game.players.slice(2)){
        const depth=-end*opponent.y;
        assert.ok(high?depth>5.7:depth<4.3,JSON.stringify({end,high,depth,snapshot:game.snapshot()}));
      }
    }finally{game.dispose();}
  }
});
test('Space stops existing momentum immediately and forward aim smashes from that fixed position',()=>{
  const {game,advance,key}=harness();game.start();
  key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
  assert.equal(game.phase,'rally');game.ball.stop();game.players[0].place(0,-5);
  const player=game.players[0];key('keydown','KeyD');advance(.2);assert.ok(player.speed>1);
  const planted={x:player.x,y:player.y};
  key('keydown','Space');advance(.05);
  assert.deepEqual({x:player.x,y:player.y},planted);assert.equal(player.speed,0);
  assert.equal(game.input.preview().type,'neutral'); // Sideways alone stays neutral.
  key('keydown','KeyW');advance(.6);
  assert.deepEqual({x:player.x,y:player.y},planted);assert.equal(game.input.preview().type,'attack');
  game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(.72,-5);
  game.ball.place(player.x+.72,player.y,2.5);game.ball.launch({x:0,y:0,z:0});
  game.ball.advance(game.ball.position,game.ball.velocity,.2); // An incoming ball past the post-hit guard.
  let hit=null;game.on('hit',shot=>{if(shot.playerId===0){
    hit=shot;assert.equal(player.speed,0);assert.deepEqual({x:player.x,y:player.y},planted);
  }});
  key('keyup','Space');advance(.15);
  assert.equal(hit?.name,'Smash',JSON.stringify(game.snapshot()));
  assert.ok(player.y>planted.y,'Movement resumes after contact.');game.dispose();
});
test('holding Space makes a touching AI partner step aside and leaves the release to the human',()=>{
  for(const end of [-1,1])for(const lane of [-1,1]){
    const {game,settings,advance,key}=harness();settings.set('playerSide',lane===1?'right':'left');game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();
    if(end===1){
      for(let i=0;i<6;i++)game.score.award(i%2);
      advance(.05);
    }
    const [player,partner]=game.players,x=-end*partner.lane*2.35;
    player.place(x,end*6.5);partner.place(x,end*6.5);
    game.rules.beginServe({id:2,team:1},-x,0);game.rules.floor(x,end*6.5);
    // Leave an old buffered AI swing to check that giving way also cancels it.
    game.ball.place(x+.72,end*6.5,2.5);game.ball.launch({x:0,y:0,z:0});game.ball.advance(game.ball.position,game.ball.velocity,.4);
    partner.update({player:partner,end,ball:game.ball,rules:{lastTeam:1},phase:'rally',chaser:1,intercept:game.ball.position},1/120,'balanced');
    assert.ok(partner.pending);game.ball.stop();
    key('keydown','Space');advance(.8);
    assert.equal(partner.controller.yieldingToPartner,true);assert.equal(partner.pending,null);
    assert.equal(player.x,x);assert.equal(player.y,end*6.5);
    assert.ok(Math.hypot(partner.x-player.x,partner.y-player.y)>1.4);
    game.ball.place(x+.72,end*6.5,2.5);game.ball.launch({x:0,y:0,z:0});game.ball.advance(game.ball.position,game.ball.velocity,.3);
    const hits=[];game.on('hit',shot=>hits.push(shot.playerId));
    key('keyup','Space');advance(.1);
    assert.deepEqual(hits,[0]);assert.equal(partner.pending,null);
    game.dispose();
  }
});

test('prepared shots keep the player still through buffering and release movement after contact or a miss',()=>{
  for(const hit of [false,true]){
    const {game,advance,key}=harness();game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();game.players[0].place(0,-5);
    const player=game.players[0];
    key('keydown','Space');key('keydown','KeyD');advance(.5);key('keyup','Space');advance(.05);
    assert.equal(player.pending?.planted,true);assert.equal(player.x,0);assert.equal(player.speed,0);
    if(hit){
      game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(.72,-5);
      game.ball.place(.72,-5,2.5);game.ball.launch({x:0,y:0,z:0});
      game.ball.advance(game.ball.position,game.ball.velocity,.2);
      let contact=false;game.on('hit',shot=>{if(shot.playerId===0){contact=true;assert.equal(player.x,0);}});
      advance(.1);assert.ok(contact);assert.equal(player.pending,null);assert.ok(player.x>0);
    }else{
      advance(.4);assert.equal(player.pending,null);assert.ok(player.x>0,'A missed swing must not leave the player frozen.');
    }
    game.dispose();
  }
});
test('pausing and focus loss cancel buffered preparation without a later ghost hit',()=>{
  for(const cancel of ['pause','blur']){
    const {game,settings,advance,key}=harness();game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
    key('keydown','Space');key('keydown','KeyW');advance(.5);key('keyup','Space');advance(.05);
    assert.equal(game.players[0].pending?.planted,true);
    if(cancel==='pause'){game.pause();game.resume();}
    else window.dispatchEvent(new Event('blur'));
    assert.equal(game.players[0].pending,null);assert.equal(game.input.preparing,false);
    key('keydown','KeyD');const x=game.players[0].x;advance(.2);
    assert.ok(game.players[0].x>x);assert.equal(game.players[0].pending,null);game.dispose();
  }
});
test('exceptional keyboard smashes near the net physically exit, score and announce por tres or por cuatro at both ends',()=>{
  for(const end of [-1,1])for(const side of [-1,0,1]){
    const {game,advance,key}=harness();game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    assert.equal(game.phase,'rally');game.ball.stop();
    if(end===1){
      for(let i=0;i<6;i++)game.score.award(i%2);
      advance(.05);
    }
    const initial=game.score.points;
    for(const player of game.players){
      if(player.id!==0)game.setController(player.id,new RemoteController());
      player.place(player.id===0?0:player.lane*2.5,game.score.end(player.team)*(player.id===0?.8:8.5));
    }
    key('keydown','ArrowUp');
    if(side)key('keydown',side*end>0?'ArrowLeft':'ArrowRight');
    key('keydown','Space');advance(.95);
    const player=game.players[0];assert.equal(player.y,end*.8);
    game.rules.beginServe({id:2,team:1},2.5,0);game.rules.floor(-2,end*5);
    game.ball.place(.72,player.y,2.9);game.ball.launch({x:0,y:0,z:0});
    game.ball.advance(game.ball.position,game.ball.velocity,.2);
    const points=[];game.on('point',event=>points.push(event));
    key('keyup','Space');
    for(let i=0;i<80&&game.phase==='rally';i++)advance(.05);
    const label=side?'Por tres':'Por cuatro',diagnostic=JSON.stringify({end,side,snapshot:game.snapshot()});
    assert.equal(game.lastShot?.name,'Smash',diagnostic);
    assert.equal(game.message?.title,`${label}!`,diagnostic);
    assert.ok(game.message.detail.startsWith(label),diagnostic);
    assert.deepEqual(game.score.points,[initial[0]+1,initial[1]],diagnostic);
    assert.equal(points.length,1);assert.ok(points[0].reason.startsWith(label));
    assert.ok(game.ball.z>(side?3:4));game.dispose();
  }
});
test('AI aim produces x3 and x4 on strong overheads with the existing difficulty charge limits', t => {
  t.mock.method(Math, 'random', MathUtils.seeded(23));
  for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) for (const end of [-1, 1]) {
    for (const [seed, kind] of [[18, 'Por cuatro'], [42, 'Por tres']]) {
      const { game, settings, key, advance } = harness();
      try {
        settings.set('difficulty', difficulty);
        game.start();
        key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
        assert.equal(game.phase, 'rally');
        const [attacker, partner] = game.players.filter(player => game.score.end(player.team) === end);
        const [hitter, defender] = game.players.filter(player => game.score.end(player.team) === -end);
        if (attacker.id !== 0) game.setController(0, new AIController(124));
        game.setController(attacker.id, new AIController(seed));
        const x = -end * attacker.lane * .6;
        attacker.place(x + Math.sign(x) * .72, end * 1.65);
        partner.place(-x, end * 3);
        hitter.place(x, -end * 5);
        defender.place(-x, -end * 7.5);
        game.rules.beginServe(attacker, x, hitter.id);
        assert.equal(game.rules.floor(-x, -end * 5), null);
        const start = { x, y: -end * 5, z: 1.3 };
        assert.equal(game.rules.hit(hitter, start, 'Lob'), null);
        game.ball.place(start.x, start.y, start.z);
        game.ball.launch(PhysicsWorld.solve(start, { x, y: end * 2.4, z: .034 }, 1.8));
        const finish = difficulty === 'hard' || difficulty === 'extreme' ? kind : null;
        let reply, point;
        game.on('hit', shot => { reply ??= shot; });
        game.on('point', result => { point ??= result; });
        for (let frame = 0; frame < 100 && !point && (!reply || finish); frame++) advance(.05);
        const diagnostic = JSON.stringify({ difficulty, end, kind, reply, point });
        assert.equal(reply?.playerId, attacker.id, diagnostic);
        assert.equal(reply.finish, finish, diagnostic);
        if (finish) {
          assert.ok(point?.reason.startsWith(finish), diagnostic);
          assert.equal(point.team, attacker.team);
        }
      } finally { game.dispose(); }
    }
  }
});
test('Easy keyboard overheads finish native AI forehands and lobs with moving balls and active defenders',()=>{
  const exits={back:0,side:0};let buffered=0;
  for(const end of [-1,1])for(const side of [-1,0,1])for(const incomingType of ['attack','defense']){
    const {game,advance,key}=harness();game.start();
    try{
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
      if(end===1){
        for(let i=0;i<6;i++)game.score.award(i%2);
        advance(.05);
      }
      game.setController(1,new RemoteController());
      const start={x:.72,y:-end*5,z:1.2};
      const sourceBall={...start,position:start,shotId:0};
      const sourcePlayer={id:2,team:1,x:0,y:start.y,speed:0,controller:{kind:'ai'}};
      const incoming=new ShotSelector(incomingType==='attack'?1076:269).choose(sourcePlayer,sourceBall,
        {bounces:1,wallRebound:false},{type:incomingType,charge:incomingType==='attack'?.13:.55,aim:{x:.7,y:end*.3}},
        -end,'balanced',{difficulty:'easy',opponents:[{id:0,team:0,x:2,y:end*2.7}]});
      assert.equal(incoming.name,incomingType==='attack'?'Forehand':'Lob');
      const contactDepth=3;
      const crossing=-Math.log(1-PhysicsWorld.DRAG*(end*contactDepth-start.y)/incoming.velocity.y)/PhysicsWorld.DRAG;
      const planned=PhysicsWorld.trajectory(start,incoming.velocity,crossing,incoming.spin).position;
      const player=game.players[0];player.place(planned.x-.72,end*contactDepth);
      for(const opponent of game.players.slice(2))opponent.place(-end*opponent.lane*2.35,-end*5);
      key('keydown','ArrowUp');if(side)key('keydown',side*end>0?'ArrowLeft':'ArrowRight');
      key('keydown','Space');advance(.9);
      game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
      game.rules.hit({id:2,team:1},{y:start.y});
      game.ball.place(start.x,start.y,start.z);game.ball.launch(incoming.velocity,incoming.spin);
      let humanHit=null;const points=[];
      game.on('hit',shot=>{if(shot.playerId===0&&!humanHit)humanHit=shot;});game.on('point',point=>points.push(point));
      advance(crossing-.18);const releasedAt=game.time;key('keyup','Space');
      for(let i=0;i<70&&game.phase==='rally'&&(!humanHit||points.length===0);i++)advance(.05);
      const diagnostic=JSON.stringify({end,side,incomingType,planned,humanHit,points,snapshot:game.snapshot()});
      assert.equal(humanHit?.finish,side?'Por tres':'Por cuatro',diagnostic);
      if(incomingType==='attack'){
        assert.ok(humanHit.contactHeight<2.22,diagnostic);
        if(humanHit.time-releasedAt>.025)buffered++;
      }else assert.ok(humanHit.contactHeight>3.15,diagnostic);
      if(points.some(point=>point.reason.startsWith(side?'Por tres':'Por cuatro')))exits[side?'side':'back']++;
    }finally{game.dispose();}
  }
  assert.ok(buffered>0,'An early release must wait for a better overhead contact.');
  assert.ok(exits.back>0&&exits.side>0,JSON.stringify(exits));
});
test('Escape pauses a serve from the initial press through charge, release and toss, then serves once',()=>{
  for(const stage of ['press','charge','release','toss']){
    const {game,advance,key}=harness();game.start();advance(.1);
    const serves=[];game.on('hit',shot=>{if(shot.name==='Underhand serve')serves.push(shot);});
    key('keydown','Space');
    if(stage!=='press')advance(.4);
    if(stage==='release'||stage==='toss')key('keyup','Space');
    if(stage==='toss')advance(.2);
    const toss=game.serveToss,power=game.servePreview.charge;
    key('keydown','Escape');key('keyup','Escape');
    key('keyup','Space');advance(.8);
    assert.equal(game.paused,true,stage);assert.equal(serves.length,0,stage);
    assert.equal(game.serveToss,toss,stage);
    key('keydown','Escape');key('keyup','Escape');advance(.1);
    assert.equal(game.servePreview.charge,power,stage);
    advance(.7);
    assert.equal(game.paused,false,stage);assert.equal(game.phase,'rally',stage);
    assert.equal(serves.length,1,stage);
    game.dispose();
  }
});
test('Escape still pauses before a serve starts charging',()=>{
  const {game,key}=harness();game.start();
  key('keydown','Escape');key('keyup','Escape');assert.equal(game.paused,true);
  key('keydown','Escape');key('keyup','Escape');assert.equal(game.paused,false);
  game.dispose();
});
test('full power serves automatically once and releasing Space afterward does not swing again',()=>{
  const {game,advance,key}=harness();game.start();advance(.1);
  for(const id of [1,2,3])game.setController(id,new RemoteController());
  const serves=[];game.on('hit',shot=>{if(shot.name==='Underhand serve')serves.push(shot);});
  key('keydown','Space');advance(.9);
  assert.equal(game.serveToss,-1);assert.equal(serves.length,0);
  advance(.15);assert.ok(game.serveToss>=0);assert.equal(game.servePreview.charge,1);
  key('keydown','ArrowDown');advance(.7);
  assert.equal(game.phase,'rally');assert.equal(serves.length,1);
  assert.equal(game.input.charge,0);assert.equal(game.players[0].pending,null);
  assert.equal(game.input.preview(),null);
  key('keyup','Space');advance(.05);assert.equal(game.players[0].pending,null);
  assert.equal(serves.length,1);
  // A fresh press in a rally still waits for release, even at full power.
  key('keydown','Space');assert.equal(game.input.poll(1.1).shot,null);
  key('keyup','Space');assert.equal(game.input.poll(.01).shot.charge,1);
  game.dispose();
});
test('keyboard serve charge survives release and produces a faster, louder controlled serve',t=>{
  const speeds=[],gains=[];
  t.mock.method(AudioManager.prototype,'play',(name,x,gain)=>{if(name==='racket')gains.push(gain);});
  for(const charge of [.15,.55]){
    const {game,advance,key}=harness();game.start();advance(.1);
    game.on('hit',shot=>{if(shot.name==='Underhand serve')speeds.push(Math.abs(game.ball.velocity.y));});
    key('keydown','Space');advance(charge);const held=game.servePreview.charge;
    assert.ok(Math.abs(held-charge)<.02);
    key('keyup','Space');advance(.05);
    assert.equal(game.input.charge,0);assert.equal(game.servePreview.charge,held);
    key('keydown','ArrowLeft');advance(.25);key('keyup','ArrowLeft');
    assert.equal(game.servePreview.charge,held);
    advance(.5);assert.equal(game.phase,'rally');game.dispose();
  }
  assert.ok(speeds[1]>speeds[0]*1.1,JSON.stringify(speeds));
  assert.equal(gains.length,2);
  assert.ok(gains[1]>gains[0]*1.7,JSON.stringify(gains));
});
test('holding keyboard serve power keeps the aim fixed and distance increments even through release',()=>{
  for(const horizontal of ['ArrowLeft',null,'ArrowRight'])for(const vertical of ['ArrowUp',null,'ArrowDown']){
    const {game,advance,key}=harness();game.start();
    try{
      if(horizontal){key('keydown',horizontal);advance(.7);key('keyup',horizontal);}
      advance(.2); // Let the server reach the selected stance before charging.
      if(vertical)key('keydown',vertical);
      key('keydown','Space');
      let heading,previous,firstIncrement;
      for(let step=0;step<18;step++){
        advance(.05);
        const preview=game.servePreview,velocity=preview.velocity;
        heading ??= velocity.x/velocity.y;
        assert.ok(Math.abs(velocity.x/velocity.y-heading)<1e-10);
        if(previous){
          const increment=Math.hypot(preview.landing.x-preview.start.x-previous.x,preview.landing.y-preview.start.y-previous.y);
          firstIncrement ??= increment;
          assert.ok(Math.abs(increment/firstIncrement-1)<.001);
        }
        previous={x:preview.landing.x-preview.start.x,y:preview.landing.y-preview.start.y};
      }
      let launched;
      game.on('hit',shot=>{if(shot.name==='Underhand serve')launched=game.ball.velocity;});
      key('keyup','Space');advance(.7);
      assert.ok(launched);assert.ok(Math.abs(launched.x/launched.y-heading)<1e-10);
    }finally{game.dispose();}
  }
});
test('keyboard forward and backward select flat or high serves and lock release-time loft through the toss',()=>{
  const launches=[];
  for(const [direction,expected] of [['ArrowUp','Flat'],[null,'Standard'],['ArrowDown','High']]){
    const {game,advance,key}=harness();game.start();advance(.1);
    if(direction)key('keydown',direction);key('keydown','Space');advance(.4);
    const preview=game.servePreview;assert.equal(preview.trajectoryLabel,expected);
    key('keyup','Space');
    if(direction){key('keyup',direction);key('keydown',direction==='ArrowUp'?'ArrowDown':'ArrowUp');}
    advance(.05);assert.equal(game.servePreview.trajectoryLabel,expected);
    assert.equal(game.servePreview.loft,preview.loft);assert.equal(game.servePreview.charge,preview.charge);
    let launched=null;game.on('hit',shot=>{if(shot.name==='Underhand serve')launched=game.ball.velocity;});
    advance(.3);assert.equal(game.servePreview.trajectoryLabel,expected);
    advance(.4);assert.ok(launched);assert.ok(Math.abs(launched.z-preview.velocity.z)<.1);
    launches.push(launched);game.dispose();
  }
  assert.ok(launches[0].z<launches[1].z&&launches[1].z<launches[2].z);
  assert.ok(Math.abs(launches[0].y)>Math.abs(launches[1].y)&&Math.abs(launches[1].y)>Math.abs(launches[2].y));
});

test('two overcharged keyboard serves produce a second serve and then a double fault',t=>{
  const chimes=[];
  t.mock.method(AudioManager.prototype,'play',name=>{if(name==='point'||name==='point-loss')chimes.push(name);});
  const {game,advance,key}=harness();game.start();advance(.1);
  const points=[];game.on('point',event=>points.push(event));
  key('keydown','Space');advance(1.05);assert.ok(game.servePreview.overpower>0);
  key('keyup','Space');advance(4.7);
  assert.equal(game.phase,'serve',JSON.stringify(game.snapshot()));
  assert.equal(game.serveAttempt,2);assert.deepEqual(game.score.points,[0,0]);
  assert.deepEqual(chimes,[]);
  key('keydown','Space');advance(1.05);key('keyup','Space');advance(4.7);
  assert.deepEqual(game.score.points,[0,1],JSON.stringify(game.snapshot()));
  assert.deepEqual(chimes,['point-loss']);
  assert.equal(points.length,1);assert.equal(points[0].reason,'Double fault');game.dispose();
});
test('a keyboard fence serve gives a second chance and an outside-box serve then double faults',()=>{
  const {game,advance,key}=harness();
  // Leave receivers stationary so they do not return the ball before it reaches the fence.
  for(const id of [2,3])game.setController(id,new RemoteController());
  game.start();advance(.1);
  const points=[];game.on('point',event=>points.push(event));
  key('keydown','ArrowLeft');advance(.7);key('keyup','ArrowLeft');
  key('keydown','Space');advance(.05);key('keyup','Space');
  for(let i=0;i<80&&game.phase!=='point';i++)advance(.05);
  assert.equal(game.message?.title,'First serve fault',JSON.stringify(game.snapshot()));
  assert.equal(game.message?.detail,'Serve touched the fence');
  assert.deepEqual(game.score.points,[0,0]);
  for(let i=0;i<80&&game.phase!=='serve';i++)advance(.05);
  assert.equal(game.phase,'serve');assert.equal(game.serveAttempt,2);
  key('keydown','ArrowRight');advance(.7);key('keyup','ArrowRight');
  key('keydown','Space');advance(.75);key('keyup','Space');
  for(let i=0;i<80&&game.phase!=='point';i++)advance(.05);
  assert.equal(game.rules.result?.reason,'Serve outside the diagonal box',JSON.stringify(game.snapshot()));
  assert.deepEqual(game.score.points,[0,1]);
  assert.equal(points.length,1);assert.equal(points[0].reason,'Double fault');game.dispose();
});
test('the enlarged paddle catches an incoming edge ball during the physics step and protects a close torso swing',()=>{
  for(const bodyHits of [false,true])for(const distance of [1.44,.1]){
    const {game,settings,advance}=harness();settings.set('difficulty',bodyHits?'hard':'easy');
    for(const player of game.players)game.setController(player.id,new RemoteController());
    game.start();
    const controller=game.players[0].controller;
    controller.submit({sequence:1,shot:{type:'neutral',charge:.1}});advance(.85);
    assert.equal(game.phase,'rally');
    game.players[0].place(0,-7);
    game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(2,-5);
    game.ball.place(distance,-7,.9);game.ball.launch({x:distance>1?-6:0,y:0,z:0});
    game.ball.advance(game.ball.position,game.ball.velocity,.3);
    const started=game.time,hits=[];
    game.on('hit',shot=>hits.push({id:shot.playerId,time:game.time}));
    controller.submit({sequence:2,shot:{type:'neutral',charge:.1}});advance(.05);
    assert.equal(hits.length,1);assert.equal(hits[0].id,0);
    assert.ok(Math.abs(hits[0].time-started-Game.STEP)<1e-8,'The swing should connect on the first physics step.');
    assert.equal(game.phase,'rally');assert.deepEqual(game.score.points,[0,0]);
    game.dispose();
  }
});
test('direct player body hits still lose the point while glancing fin-edge passes stay live',()=>{
  for(const [distance,bodyFault] of [[.1,true],[.21,false]]){
    const {game,settings,advance,key}=harness();settings.set('difficulty','hard');game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    game.players[0].place(0,-7);
    game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(2,-5);
    game.ball.place(distance,-7,.9);game.ball.launch({x:0,y:0,z:0});
    advance(.3);
    if(bodyFault){
      assert.equal(game.message?.detail,'Ball touched a fish');assert.deepEqual(game.score.points,[0,1]);
      assert.equal(game.rallyCall.kind, 'fish'); assert.equal(game.rallyCall.playerId, 0);
    }
    else{assert.equal(game.phase,'rally');assert.deepEqual(game.score.points,[0,0]);}
    game.dispose();
  }
});
test('body-hit faults can be disabled and restored immediately for every fish at both ends',()=>{
  for(const end of [-1,1])for(const id of [0,1,2,3]){
    const {game,settings,advance,key}=harness();game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
    for(const player of game.players){
      game.setController(player.id,new RemoteController());
      player.place(player.lane*2.35,game.score.end(player.team)*9);
    }
    const player=game.players[id],playerEnd=game.score.end(player.team);
    const before=[...game.score.points];
    player.place(0,playerEnd*6);
    const server=game.players.find(other=>other.team!==player.team);
    game.rules.beginServe(server,-2.5,id);game.rules.floor(.1,playerEnd*6);
    game.ball.place(.1,playerEnd*6,.9);game.ball.launch({x:0,y:0,z:0});
    game.ball.advance(game.ball.position,game.ball.velocity,.3);
    settings.set('difficulty',id%2?'medium':'easy');advance(.05);
    assert.equal(game.phase,'rally');assert.deepEqual(game.score.points,before);assert.equal(game.rules.result,null);
    settings.set('difficulty',id%2?'extreme':'hard');advance(.05);
    assert.equal(game.phase,'point');assert.equal(game.message?.detail,'Ball touched a fish');
    assert.equal(game.score.points[1-player.team],before[1-player.team]+1);
    game.dispose();
  }
});
test('full-power keyboard lobs go long and award the opponents the point with active defenders',()=>{
  for(const end of [-1,1])for(const depth of [2,5]){
    const {game,advance,key}=harness();
    try{
      game.start();key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
      assert.equal(game.phase,'rally');game.ball.stop();
      if(end===1){
        for(let i=0;i<6;i++)game.score.award(i%2);
        advance(.05);
      }
      game.setController(1,new RemoteController());game.players[0].place(0,end*depth);
      key('keydown','ArrowDown');key('keydown','Space');advance(1.05);
      for(const player of game.players.slice(2))player.place(-end*player.lane*2.35,-end*1.2);
      game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(.72,end*depth);
      game.ball.place(.72,end*depth,1);game.ball.launch({x:0,y:0,z:0});
      game.ball.advance(game.ball.position,game.ball.velocity,.2);
      const points=[],hits=[];
      game.on('point',point=>points.push(point));game.on('hit',shot=>hits.push(shot));
      const before=game.score.points[1];key('keyup','Space');
      for(let i=0;i<70&&game.phase==='rally';i++)advance(.05);
      const diagnostic=JSON.stringify({end,depth,points,hits,snapshot:game.snapshot()});
      assert.equal(hits.length,1,diagnostic);assert.equal(hits[0].name,'Lob',diagnostic);
      assert.equal(hits[0].playerId,0,diagnostic);
      assert.equal(game.score.points[1],before+1,diagnostic);
      assert.equal(points.length,1,diagnostic);
      assert.equal(points[0].reason,depth===2?'Ball out before a bounce':'Glass or fence before the floor',diagnostic);
      if (depth === 2) assert.equal(game.message.detail, 'Over the back wall before a bounce', diagnostic);
    }finally{game.dispose();}
  }
});
test('a wide lob ends the point at the side fence and keeps flying past its exit marker', () => {
  let markerDrawn = false;
  const fixture = harness({ canvasMethods: {
    setLineDash(pattern) { if (pattern[0] === 3 && pattern[1] === 3) markerDrawn = true; }
  } });
  const { game, advance } = fixture;
  const exits = [];
  game.on('point', event => {
    if (event.reason === 'Ball out before a bounce' && event.team === 0) {
      markerDrawn = false;
      exits.push({ ball: game.ball.position, marker: game.rules.call.position,
        detail: game.message.detail });
    }
  });
  try {
    replayOpponentReturn(fixture, 'Lob', { x: 1.55, y: 3, z: 1.4 }, { x: 5, y: -4.5, z: 3.35 }, .85);
    advance(.9);
    assert.equal(exits.length, 1, JSON.stringify(exits));
    advance(.9);
    const [{ ball, marker, detail }] = exits;
    assert.ok(Math.abs(ball.x) > 4.95 && Math.abs(ball.y) > 4 && Math.abs(ball.y) < 5 && ball.z > 3);
    assert.equal(detail, 'Over the side fence before a bounce');
    assert.ok(Math.abs(game.ball.x) > Math.abs(ball.x) + 1, 'The ball moves past the fence after the point.');
    assert.deepEqual(game.rallyCall.position, marker);
    assert.equal(game.pointBallOpacity, 0);
    assert.ok(markerDrawn, 'The point screen draws the exit marker.');
  } finally { game.dispose(); }
});
test('the ball keeps rebounding briefly after a double bounce while the point is settled', () => {
  const { game, key, advance } = harness();
  game.start();
  key('keydown', 'Space'); advance(.05); key('keyup', 'Space'); advance(.85);
  for (const player of game.players) {
    game.setController(player.id, new RemoteController());
    player.place(3, game.score.end(player.team) * 7);
  }
  game.rules.beginServe(game.players[0], 2.5, 2);
  game.rules.floor(-2, 5);
  game.rules.hit(game.players[2], { y: 5 }, 'Volley');
  game.rules.floor(0, -4);
  game.ball.place(0, -4, .18);
  game.ball.launch({ x: 0, y: -3, z: -2 });
  const points = [];
  game.on('point', event => points.push(event));
  try {
    advance(.1);
    assert.equal(game.phase, 'point');
    assert.equal(game.ball.active, false);
    assert.equal(game.message.detail, 'Double bounce');
    assert.deepEqual(game.score.points, [0, 1]);
    const firstFrame = game.ball.position;
    advance(.15);
    assert.ok(game.ball.y < firstFrame.y && game.ball.z > firstFrame.z, 'The ball still follows its rebound.');
    game.pause();
    const pausedBall = game.ball.snapshot();
    advance(.25);
    assert.deepEqual(game.ball.snapshot(), pausedBall);
    game.resume();
    advance(.25);
    assert.ok(game.pointBallOpacity > 0 && game.pointBallOpacity < 1);
    advance(.2);
    assert.equal(game.pointBallOpacity, 0);
    assert.equal(points.length, 1);
    assert.deepEqual(game.score.points, [0, 1]);
    advance(1.85);
    assert.equal(game.phase, 'serve');
    assert.equal(game.pointBallOpacity, null);
  } finally { game.dispose(); }
});
test('a live fence impact plays the metallic fence sample rather than the bubble sound',()=>{
  const play=AudioManager.prototype.play,sounds=[];
  AudioManager.prototype.play=function(name){sounds.push(name);};
  let game;
  try{
    const session=harness();game=session.game;game.start();
    session.key('keydown','Space');session.advance(.05);session.key('keyup','Space');session.advance(.85);
    game.rules.beginServe({id:2,team:1},-2.5,0);game.rules.floor(2,-3);
    game.ball.place(4.94,-3,1);game.ball.launch({x:12,y:0,z:0});sounds.length=0;
    session.advance(.05);assert.ok(sounds.includes('fence'));assert.ok(!sounds.includes('bubble'));
  }finally{game?.dispose();AudioManager.prototype.play=play;}
});
test('ordinary diagonal keyboard returns can bounce then hit the mesh from net position at both ends',()=>{
  const play=AudioManager.prototype.play;
  for(const end of [-1,1])for(const side of [-1,1])for(const bounces of [0,1]){
    const sounds=[];let game;
    AudioManager.prototype.play=function(name){sounds.push(name);};
    try{
      const session=harness();game=session.game;const {key,advance}=session;game.start();
      key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
      game.ball.stop();
      if(end===1){
        for(let i=0;i<6;i++)game.score.award(i%2);
        advance(.05);
      }
      for(const player of game.players){
        if(player.id!==0)game.setController(player.id,new RemoteController());
        player.place(player.id===0?0:player.lane*2.5,game.score.end(player.team)*(player.id===0?3:8.5));
      }
      key('keydown','ArrowUp');
      key('keydown',side*end>0?'ArrowLeft':'ArrowRight');
      key('keydown','Space');advance(.35);
      game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
      game.rules.hit({id:2,team:1},{y:-end*5});
      if(bounces)game.rules.floor(.9,end*3);
      game.ball.place(.9,end*3,1.3);game.ball.launch({x:0,y:0,z:0});
      game.ball.advance(game.ball.position,game.ball.velocity,.2);
      sounds.length=0;key('keyup','Space');
      for(let i=0;i<80&&game.phase==='rally'&&!sounds.includes('fence');i++)advance(.05);
      const diagnostic=JSON.stringify({end,side,bounces,sounds,snapshot:game.snapshot()});
      assert.equal(game.lastShot?.name,bounces?'Forehand':'Volley',diagnostic);
      assert.deepEqual(sounds.filter(name=>['bounce','fence','glass'].includes(name)),['bounce','fence'],diagnostic);
      assert.equal(game.rules.result,null,diagnostic);
    }finally{game?.dispose();AudioManager.prototype.play=play;}
  }
});
test('fence cuts and por tres/cuatro beat active defenders while positioned opponents can still return finishes',()=>{
  const play=AudioManager.prototype.play;
  const totals={fence:0,side:0,back:0,returned:0,finishReturned:0};
  for(const kind of ['fence','side','back'])for(const end of [-1,1])for(const side of (kind==='back'?[0]:[-1,1])){
    for(const x of [-2,0,2])for(const defenderDepth of [1.2,3.6])for(const depth of (kind==='fence'?[1.5,3]:[1.4,1.9])){
      const sounds=[];let game;
      try{
        const session=harness();game=session.game;const {settings,key,advance}=session;
        settings.set('difficulty','hard');game.start();
        key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);game.ball.stop();
        if(end===1){
          for(let i=0;i<6;i++)game.score.award(i%2);
          advance(.05);
        }
        game.setController(1,new RemoteController());
        game.setController(2,new AIController(71));game.setController(3,new AIController(81));
        game.players[0].place(x,end*depth);
        game.rules.beginServe({id:0,team:0},2.5,2);game.rules.floor(-2,-end*5);
        game.rules.hit({id:2,team:1},{y:-end*5});
        key('keydown','ArrowUp');
        if(side)key('keydown',side*end>0?'ArrowLeft':'ArrowRight');
        key('keydown','Space');advance(kind==='fence'?.35:.8);
        const coverage = kind === 'back' && defenderDepth === 3.6 ? .75 : 2.35;
        for(const player of game.players.slice(2))player.place(-end*player.lane*coverage,-end*defenderDepth);
        game.ball.place(x+.95,end*depth,kind==='fence'?1.3:2.6);
        game.ball.launch({x:0,y:0,z:0});game.ball.advance(game.ball.position,game.ball.velocity,.2);
        AudioManager.prototype.play=name=>sounds.push(name);
        let returned=false,hit=null;const points=[];
        game.on('hit',shot=>{if(shot.playerId===0)hit=shot;else if(shot.playerId>=2)returned=true;});
        game.on('point',point=>points.push(point));key('keyup','Space');
        for(let i=0;i<80&&game.phase==='rally'&&!returned&&!sounds.includes('fence');i++)advance(.05);
        const diagnostic=JSON.stringify({kind,end,side,x,defenderDepth,sounds,points,snapshot:game.snapshot()});
        assert.ok(hit,diagnostic);
        if(returned){totals.returned++;if(kind!=='fence')totals.finishReturned++;}
        else if(kind==='fence'&&sounds.includes('fence')){
          totals.fence++;assert.ok(sounds.indexOf('bounce')<sounds.indexOf('fence'),diagnostic);
        }else if(kind!=='fence'){
          assert.ok(points.some(point=>point.reason.startsWith(kind==='side'?'Por tres':'Por cuatro')),diagnostic);
          totals[kind]++;
        }
        assert.ok(!points.some(point=>point.reason===RallyRules.OWN_SIDE_BOUNCE),diagnostic);
      }finally{game?.dispose();AudioManager.prototype.play=play;}
    }
  }
  assert.ok(totals.fence>=8&&totals.side>=8&&totals.back>=4,JSON.stringify(totals));
  assert.ok(totals.finishReturned>0,`An active defender in position must still be able to return a finish: ${JSON.stringify(totals)}`);
});
test('AI plays reachable corner shots early and can still return a double-glass ball',()=>{
  for(const end of [-1,1])for(const sign of [-1,1])for(const [width,depth] of [[4.9,8.8],[4.9,9.95]]){
    const {game,advance,key,settings}=harness();
    settings.set('difficulty','hard');
    Object.defineProperty(settings,'preset',{value:{...settings.preset,ballSpeed:1,bodyHits:false}});
    game.ball.speed=1;game.start();
    key('keydown','Space');advance(.05);key('keyup','Space');advance(.85);
    if(end===1)for(let i=0;i<6;i++)game.score.award(i%2);
    game.players[0].setLane(end*sign);game.players[0].place(-sign*2.35,end*6.5);
    game.players[1].setLane(-end*sign);game.players[1].place(sign*2.35,end*6.5);
    for(const player of game.players.slice(2))player.place(player.lane*2.35,-end*3);
    game.rules.beginServe({id:0,team:0},-sign*2.5,2);game.rules.floor(sign*2,-end*5);
    game.rules.hit({id:2,team:1},{y:-end*5});
    const start={x:-sign*2,y:-end*3,z:1.2},target={x:sign*width,y:end*depth,z:.034};
    game.ball.place(start.x,start.y,start.z);game.ball.launch(PhysicsWorld.solve(start,target,1.3),1.8);
    let returned=null,crossed=false,glassContacts=0;
    game.on('hit',shot=>{
      if(shot.playerId===1&&!returned)returned=shot;
      else if(returned&&shot.playerId>=2)crossed=true;
    });
    for(let step=0;step<100&&game.phase==='rally'&&!crossed;step++){
      advance(.05);glassContacts=Math.max(glassContacts,game.rules.glassContacts);
      if(returned&&game.ball.y*end<0)crossed=true;
    }
    assert.ok(returned&&crossed,JSON.stringify({end,sign,width,depth,snapshot:game.snapshot()}));
    if(depth===8.8) assert.ok(glassContacts>=2&&returned.afterGlass,JSON.stringify({end,sign,depth,glassContacts}));
    else assert.equal(returned.afterGlass,false);
    game.dispose();
  }
});
test('an AI first-serve fault is followed by a slower second serve aimed safely toward the middle',()=>{
  const {game,advance}=harness();game.setController(0,new AIController(4));
  for(const id of [1,2,3])game.setController(id,new RemoteController());game.start();
  const serves=[];let firstFault=false;
  game.on('hit',shot=>{if(shot.name==='Underhand serve')serves.push({attempt:game.serveAttempt,
    placement:(Math.abs(game.players[0].x)-1.6)/2,speed:Math.hypot(game.ball.velocity.x,game.ball.velocity.y)});});
  for(let step=0;step<300;step++){
    advance(.05);firstFault ||= game.serveAttempt===2;
    if(serves.length===2&&game.rules.landed)break;
  }
  assert.ok(firstFault);assert.equal(serves.length,2,JSON.stringify(game.snapshot()));
  assert.equal(serves[0].attempt,1);assert.equal(serves[1].attempt,2);
  assert.ok(serves[1].speed<serves[0].speed);assert.ok(serves[1].placement<.36);
  assert.equal(game.rules.result,null);assert.equal(game.rules.landed,true);game.dispose();
});
