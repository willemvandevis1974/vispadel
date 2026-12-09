import test from 'node:test';
import assert from 'node:assert/strict';
import AIController from '../js/AIController.js';
import AIShotTactics from '../js/AIShotTactics.js';
import MathUtils from '../js/MathUtils.js';
import InterceptionPlanner from '../js/InterceptionPlanner.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import ServePlanner from '../js/ServePlanner.js';
import Court from '../js/Court.js';
import Ball from '../js/Ball.js';
import Player from '../js/Player.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import ShotSelector from '../js/ShotSelector.js';

test('AI tactics increasingly find the open lane while keeping other returns possible', () => {
  for (const end of [-1, 1]) for (const openSide of [-1, 1]) {
    let previous = 0;
    for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
      const court = new Court(), physics = new PhysicsWorld(court), shots = new ShotSelector(23);
      const tactics = new AIShotTactics(shots, physics, MathUtils.seeded(73));
      const ball = new Ball(); ball.place(0, end * 4, .95); ball.launch({ x: 0, y: end * 2, z: 0 });
      const player = { id: 1, team: 0, x: -openSide * .72, y: end * 4, speed: 0,
        controller: { kind: 'ai', contactPressure: () => 0 } };
      const opponents = [3.7, 2.8].map((x, i) => ({ x: -openSide * x, y: -end * (5 + i * 2),
        velocity: { x: 0, y: 0 }, maxSpeed: 4.4 }));
      const rules = { lastTeam: 1, bounces: 1, wallRebound: false };
      const context = { player, ball, rules, end, difficulty, opponents };
      let openBounces = 0, otherBounces = 0;
      for (let i = 0; i < 240; i++) {
        const original = { type: 'attack', charge: .13, aim: { x: [-.7, 0, .7][i % 3], y: -end * .3 } };
        const command = tactics.choose(original, context);
        const shot = shots.choose(player, ball, rules, command, end, 'balanced', { difficulty, opponents });
        const flight = new Ball(); flight.place(ball.x, ball.y, ball.z); flight.launch(shot.velocity, shot.spin);
        let bounce = null;
        const liveRules = { floor: (x, y) => { bounce = { x, y }; }, net() {}, wall() {}, out() {} };
        for (let frame = 0; frame < 360 && !bounce; frame++) if (physics.step(flight, liveRules, 1 / 120)) break;
        if (bounce?.y * end < 0) {
          if (bounce.x * openSide > 1.5) openBounces++;
          else otherBounces++;
        }
      }
      const diagnostic = JSON.stringify({ end, openSide, difficulty, openBounces, otherBounces, previous });
      assert.ok(openBounces > previous && otherBounces > 10, diagnostic);
      previous = openBounces;
    }
  }
});

test('tactical previews preserve shot variation and pressure preserves the defensive return', () => {
  const shots = new ShotSelector(23), control = new ShotSelector(23);
  const tactics = new AIShotTactics(shots, new PhysicsWorld(new Court()), () => .9);
  const ball = new Ball(); ball.place(0, 4, .95); ball.launch({ x: 0, y: 2, z: 0 });
  let pressure = .8;
  const player = { id: 1, team: 0, x: -.72, y: 4, speed: 0,
    controller: { kind: 'ai', contactPressure: () => pressure } };
  const rules = { lastTeam: 1, bounces: 1, wallRebound: false };
  const command = { type: 'defense', charge: .55, aim: { x: .6, y: -.3 } };
  const opponents = [{ x: -2, y: -5, velocity: { x: 0, y: 0 }, maxSpeed: 4.4 }];
  const context = { player, ball, rules, end: 1, difficulty: 'extreme', opponents };
  assert.equal(tactics.choose(command, context), command);
  pressure = 0;
  const candidate = tactics.choose(command, context);
  assert.deepEqual(shots.choose(player, ball, rules, candidate, 1, 'balanced', context),
    control.choose(player, ball, rules, candidate, 1, 'balanced', context));
});

test('AI occasionally chooses full cross-court aim and reaches side glass after a legal bounce', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) for (const end of [-1, 1]) for (const side of [-1, 1]) {
    let wideShots = 0, sideGlassShots = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const court = new Court(), score = new Scoreboard(), ball = new Ball(), events = [];
      if (end === 1) for (let i = 0; i < 4; i++) score.award(0);
      const rules = new RallyRules(court, score);
      const player = new Player({ id: 1, team: 0, lane: end * side, name: 'Test', sprite: 'pip', controller: new AIController(seed) });
      player.place(-side * 2.35, end * 7);
      rules.beginServe({ id: 2, team: 1 }, 2.5, 1); rules.floor(-2, end * 5);
      ball.place(player.x - side * .72, player.y, 1); ball.launch({ x: 0, y: end * 2, z: 0 });
      ball.advance(ball.position, ball.velocity, .65);
      player.update({ player, ball, rules, end, phase: 'rally', chaser: 1, intercept: ball.position, difficulty }, 1 / 120, 'balanced');
      const command = player.pending;
      assert.ok(command);
      if (command.type !== 'neutral') continue;
      wideShots++;
      assert.deepEqual(command.aim, { x: side, y: 0 });
      const shot = new ShotSelector(seed).choose(player, ball, rules, command, end, 'balanced', { difficulty });
      assert.equal(rules.hit(player, ball, shot.name), null);
      ball.launch(shot.velocity, shot.spin);
      const physics = new PhysicsWorld(court, (type, point) => events.push({ type, ...point }), () => .9);
      for (let step = 0; step < 600 && !rules.result && events.length < 2; step++) physics.step(ball, rules, 1 / 120);
      if (events[0]?.type === 'bounce' && events[0].x * side > 4.2 && events[0].y * end < 0 &&
          events[1]?.type === 'glass' && events[1].axis === 'x' && events[1].x * side > 4.9 && !rules.result) sideGlassShots++;
    }
    const diagnostic = JSON.stringify({ difficulty, end, side, wideShots, sideGlassShots });
    assert.ok(wideShots > 0 && wideShots < 20, diagnostic);
    assert.ok(sideGlassShots > 0, diagnostic);
  }
});

test('AI soft touches stay ordinary returns while powered sidewall boasts remain available',()=>{
  let soft=0,powered=0,boasts=0;
  for(const end of [-1,1])for(const side of [-1,1])for(let seed=1;seed<=100;seed++){
    const ai=new AIController(seed),ball=new Ball();
    const player={id:1,team:0,lane:-end*side,x:side*3.98,y:end*8,speed:0,velocity:{x:0,y:0},controller:ai};
    ball.place(side*4.7,player.y,.8);ball.launch({x:0,y:end*2,z:0});ball.advance(ball.position,ball.velocity,.6);
    const rules={lastTeam:1,service:false,bounces:1,wallRebound:false};
    const command=ai.sample({player,ball,rules,end,phase:'rally',chaser:1,intercept:ball.position},1/120);
    assert.ok(command.shot);
    const intent={...command.shot,aim:command.aim};
    const shot=new ShotSelector().choose(player,ball,rules,intent,end);
    if(intent.charge<.5){
      soft++;assert.notEqual(shot.name,'Sidewall boast',JSON.stringify({seed,end,side,intent}));
      assert.equal(ShotSelector.sidewallStatus(player,ball,rules,intent,end),null);
      player.controller={kind:'human'};
      if(command.aim.x*side>=.65){
        assert.equal(new ShotSelector().choose(player,ball,rules,intent,end).name,'Sidewall boast','Human power remains the player\'s choice.');
      }
    }else{
      powered++;
      if(shot.name==='Sidewall boast')boasts++;
    }
  }
  assert.ok(soft>100&&powered>100&&boasts>20,JSON.stringify({soft,powered,boasts}));
});

test('a nearby AI gives a preparing human room and keeps the shot free through release',()=>{
  for(const end of [-1,1])for(const lane of [-1,1]){
    const ai=new AIController(71),x=Court.laneCenter(lane,end);
    const player=new Player({id:1,team:0,lane,name:'Partner',sprite:'coral',controller:ai});
    const partner={id:0,team:0,x,y:end*6.5,controller:{kind:'human',charge:.2},pending:null,swing:0};
    player.place(x,end*6.5);
    const ball=new Ball();ball.place(x+.72,end*6.5,2.5);ball.launch({x:0,y:0,z:0});ball.advance(ball.position,ball.velocity,.4);
    const context={player,partner,ball,end,phase:'rally',chaser:1,intercept:ball.position,rules:{lastTeam:1,service:false}};
    for(let i=0;i<120;i++){
      player.update(context,1/120,'balanced');
      assert.equal(player.pending,null,'The AI must leave the prepared shot to its partner even when selected as chaser.');
    }
    assert.ok(Math.hypot(player.x-partner.x,player.y-partner.y)>1.45);
    const clear={x:player.x,y:player.y};
    partner.controller.charge=0;partner.pending={type:'neutral'};
    for(let i=0;i<30;i++)player.update(context,1/120,'balanced');
    assert.ok(Math.hypot(player.x-partner.x,player.y-partner.y)>1.45,'Stay clear of a buffered release.');
    partner.pending=null;partner.swing=.5;player.update(context,1/120,'balanced');
    assert.equal(ai.yieldingToPartner,true);
    partner.swing=0;
    for(let i=0;i<30;i++)player.update(context,1/120,'balanced');
    assert.equal(ai.yieldingToPartner,false);
    assert.ok(Math.abs(player.x-partner.x)<Math.abs(clear.x-partner.x),'Resume normal interception after preparation ends.');
  }
});

test('partner yielding uses a clear escape at side and back glass at either end',()=>{
  for(const end of [-1,1])for(const lane of [-1,1])for(const depth of [6.5,9.3]){
    const ai=new AIController(71),side=-end*lane;
    const player=new Player({id:1,team:0,lane,name:'Partner',sprite:'coral',controller:ai});
    player.place(side*4.6,end*depth);
    const partner={id:0,team:0,x:side*4.4,y:end*depth,controller:{kind:'human',charge:.2}};
    const context={player,partner,end,ball:{active:false},phase:'rally',rules:{lastTeam:1}};
    for(let i=0;i<120;i++)player.update(context,1/120,'balanced');
    assert.ok(Math.hypot(player.x-partner.x,player.y-partner.y)>1.45);
    assert.ok(Math.abs(player.x)<=4.66&&player.y*end>=.38&&player.y*end<=9.65);
    assert.ok((player.y-partner.y)*end*(depth>9?-1:1)>1.4);
    ai.reset();assert.equal(ai.yieldingToPartner,false);
  }
});

test('only a nearby eligible human partner preparing a return takes priority',()=>{
  for(const variant of ['not preparing','distant','opponent','AI partner','wrong receiver','outgoing','serve']){
    const ai=new AIController(71),player={id:1,team:0,lane:1,x:2,y:-6.5,velocity:{x:0,y:0}};
    const partner={id:0,team:0,x:2,y:-6.5,controller:{kind:'human',charge:.2}};
    const context={player,partner,end:-1,ball:{active:false},phase:'rally',rules:{lastTeam:1}};
    if(variant==='not preparing')partner.controller.charge=0;
    if(variant==='distant')partner.x=-2;
    if(variant==='opponent')partner.team=1;
    if(variant==='AI partner')partner.controller.kind='ai';
    if(variant==='wrong receiver')Object.assign(context.rules,{service:true,receiver:1});
    if(variant==='outgoing')context.rules.lastTeam=0;
    if(variant==='serve')context.phase='serve';
    ai.sample(context,1/120);assert.equal(ai.yieldingToPartner,false,variant);
  }
});

test('AI second serves use controlled power and middle placement at both ends and service boxes',()=>{
  for(const end of [-1,1])for(const box of [-1,1])for(let seed=1;seed<=40;seed++){
    const ai=new AIController(seed);ai.reset();
    const serve=new ServePlanner();serve.reset(box*2.65,end);
    const player={id:2,team:1,lane:1,x:box*2.65,y:end*8.4};
    let shot;
    for(let i=0;i<160&&!shot;i++){
      const command=ai.sample({player,end,ball:{active:false},rules:{},phase:'serve',server:2,
        serveAge:i/120,serveAttempt:2,servePlacement:serve.placement},1/120);
      serve.update(command.aim.x,1/120);shot=command.shot;
    }
    assert.ok(shot&&shot.charge>=.44&&shot.charge<=.54);
    assert.ok(serve.placement>=.16&&serve.placement<=.36);
    serve.setPower(shot.charge);
    const start={x:serve.stance.x-box*.3,y:end*8.05,z:.657};
    const score=new Scoreboard();if(end===-1)for(let i=0;i<4;i++)score.award(0);
    assert.equal(score.end(1),end);
    const court=new Court(),rules=new RallyRules(court,score),ball=new Ball();
    rules.beginServe(player,serve.stance.x,0);ball.place(start.x,start.y,start.z);ball.launch(serve.velocity(start),-.5);
    const physics=new PhysicsWorld(court,()=>{},()=>.9);
    for(let step=0;step<330&&!rules.result;step++)physics.step(ball,rules,1/120);
    assert.notEqual(rules.result?.type,'fault',JSON.stringify({end,box,seed,result:rules.result}));
  }
});

test('AI chooses a slower back-glass return for a fast legal ball and keeps that plan as it slows',()=>{
  for(const end of [-1,1]){
    const ball=new Ball();ball.place(-end*2,end*5,.8);ball.launch({x:0,y:end*9,z:3});
    const player={id:0,team:0,lane:1,x:-end*2.72,y:end*7,controller:{kind:'ai',waitingForGlass:false}};
    const path=new PhysicsWorld(new Court()).predict(ball,end,3.5,1),planner=new InterceptionPlanner();
    const plan=planner.choose([player],path,ball,end);
    assert.ok(path.some(point=>point.backGlassContacts===0));
    assert.equal(plan.waitForBackGlass,true);assert.ok(plan.intercept.backGlassContacts>0);
    player.controller.waitingForGlass=true;ball.launch({x:0,y:end*6,z:3});
    assert.equal(planner.choose([player],path,ball,end).waitForBackGlass,true);
    player.controller={kind:'human'};
    assert.equal(planner.choose([player],path,ball,end).waitForBackGlass,false);
  }
});

test('AI takes short balls directly rather than waiting for a back-glass rebound that will never arrive',()=>{
  const ball=new Ball();ball.place(2,-4,.7);ball.launch({x:0,y:-2,z:0});
  const player={id:0,team:0,lane:1,x:2.72,y:-4.5,controller:{kind:'ai'}};
  const path=new PhysicsWorld(new Court()).predict(ball,-1,3.5,0);
  assert.equal(new InterceptionPlanner().choose([player],path,ball,-1).waitForBackGlass,false);
});

test('a prepared single or double glass return is attempted even when the error roll would reject an ordinary contact',()=>{
  for(const glassContacts of [1,2])for(const end of [-1,1])for(const sign of [-1,1])for(const z of [.8,2.2]){
    const ai=new AIController(1972),ball=new Ball();
    const player={id:1,team:0,lane:-end*sign,x:sign*3.73,y:end*9.16,speed:0,velocity:{x:0,y:0}};
    ball.place(sign*4.45,end*9,z);ball.launch({x:-sign*3,y:-end*4,z:1});ball.advance(ball.position,ball.velocity,.4);
    const command=ai.sample({player,ball,end,phase:'rally',chaser:1,waitForBackGlass:false,
      rules:{lastTeam:1,service:false,wallRebound:true,glassContacts},intercept:{x:sign*4.45,y:end*9,z}},1/120);
    assert.ok(command.shot,JSON.stringify({glassContacts,end,sign,z,command}));
    assert.equal(command.shot.type,z<1.85?'defense':'attack');
  }
});

test('AI lets a fast ball pass, avoids a body touch, and returns it after the actual back-glass rebound',()=>{
  for(const end of [-1,1])for(const lane of [-1,1]){
    const score=new Scoreboard();if(end===1)for(let i=0;i<4;i++)score.award(0);
    const court=new Court(),rules=new RallyRules(court,score),ball=new Ball(),x=-end*lane*2;
    const player=new Player({id:0,team:0,lane,name:'Test',sprite:'pip',controller:new AIController(71)});
    player.place(x+Math.sign(x)*1.35,end*7);
    rules.beginServe({id:2,team:1},-x,0);rules.floor(x,end*5);
    rules.hit(player,{y:end*5});rules.hit({id:2,team:1},{y:-end*5});rules.floor(x,end*4);
    ball.place(x,end*5,.8);ball.launch({x:0,y:end*9,z:3});
    let backGlass=false,returned=false,waited=false;
    const physics=new PhysicsWorld(court,(type,point)=>{if(type==='glass'&&point.axis==='y')backGlass=true;});
    const planner=new InterceptionPlanner(),selector=new ShotSelector();
    for(let step=0;step<360&&!returned&&!rules.result;step++){
      const plan=planner.choose([player],physics.predict(ball,end,3.5,rules.bounces),ball,end);
      player.update({player,end,ball,rules,phase:'rally',...plan},1/120,'balanced');
      waited ||= player.controller.waitingForGlass;
      if(player.pending&&ball.age>.18){
        assert.ok(backGlass,'AI must let the inbound ball reach the back glass first.');
        const shot=selector.choose(player,ball,rules,player.pending,end);
        player.consumeShot();assert.equal(rules.hit(player,ball),null);ball.launch(shot.velocity,shot.spin);returned=true;
      }
      physics.step(ball,rules,1/120);
      assert.ok(Math.hypot(player.x-ball.x,player.y-ball.y)>.19||ball.z>1.5||ball.z<.3,'AI should stand beside the incoming ball.');
    }
    assert.ok(waited&&backGlass&&returned,JSON.stringify({end,lane,waited,backGlass,returned,ball:ball.snapshot(),player:player.snapshot(),result:rules.result}));
    for(let step=0;step<350&&ball.y*end>=0&&!rules.result;step++)physics.step(ball,rules,1/120);
    assert.ok(ball.y*end<0,JSON.stringify({ball:ball.snapshot(),result:rules.result}));
  }
});
