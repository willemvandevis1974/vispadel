import test from 'node:test';
import assert from 'node:assert/strict';
import FenceRebound from '../js/FenceRebound.js';
import PhysicsWorld from '../js/PhysicsWorld.js';
import Court from '../js/Court.js';
import Ball from '../js/Ball.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';

test('half of the probability range produces a mesh kick, staying inward without gaining energy',()=>{
  let kicks=0;
  for(let trial=0;trial<100;trial++)for(const axis of ['x','y'])for(const sign of [-1,1]){
    let calls=0;const fence=new FenceRebound(()=>calls++===0?(trial+.5)/100:.9);
    const velocity={x:3,y:4,z:-2};velocity[axis]*=sign;
    const before={...velocity},speed=Math.hypot(...Object.values(before));
    const changed=fence.apply(velocity,axis);if(changed)kicks++;
    assert.equal(Math.sign(velocity[axis]),Math.sign(before[axis]));
    assert.ok(Math.hypot(...Object.values(velocity))<=speed+1e-10);
    if(changed)assert.notDeepEqual(velocity,before);else assert.deepEqual(velocity,before);
  }
  assert.equal(kicks,200);
});

test('live fence contacts report the material and kick; prediction never samples random deflections',()=>{
  for(const kick of [false,true]){
    const court=new Court(),score=new Scoreboard(),rules=new RallyRules(court,score),ball=new Ball(),events=[];
    rules.beginServe({id:0,team:0},2.5,2);rules.floor(-2,5);rules.hit({id:2,team:1},{y:5});rules.floor(2,-3);
    ball.place(4.94,-3,1);ball.launch({x:12,y:1,z:0});
    let calls=0;const physics=new PhysicsWorld(court,(type,point)=>events.push({type,...point}),()=>{calls++;return kick?.1:.9;});
    physics.predict(ball,-1,2,1);assert.equal(calls,0);
    physics.step(ball,rules,1/120);assert.equal(events[0].type,'fence');assert.equal(events[0].deflected,kick);
    assert.ok(ball.velocity.x<0);assert.equal(rules.result,null);
  }
});

test('glass stays predictable and fence serves remain faults whether the mesh kicks or not',()=>{
  for(const kick of [false,true]){
    const court=new Court(),score=new Scoreboard(),rules=new RallyRules(court,score),ball=new Ball();
    rules.beginServe({id:0,team:0},2.5,2);rules.floor(-2,3);
    ball.place(-4.94,3,1);ball.launch({x:-12,y:0,z:0});
    new PhysicsWorld(court,()=>{},()=>kick?.1:.9).step(ball,rules,1/120);
    assert.equal(rules.result.type,'fault');assert.equal(rules.result.reason,'Serve touched the fence');
  }
  const court=new Court(),score=new Scoreboard(),rules=new RallyRules(court,score),ball=new Ball();
  rules.beginServe({id:0,team:0},2.5,2);rules.floor(-2,6);
  ball.place(-4.94,8,1);ball.launch({x:-12,y:0,z:0});
  new PhysicsWorld(court,()=>{},()=>{throw Error('Glass must not use fence randomness.');}).step(ball,rules,1/120);
  assert.ok(ball.velocity.x>0);assert.equal(rules.result,null);
});

test('surface history uses elapsed player time, survives later glass, and resets at the next stroke',()=>{
  const ball=new Ball();ball.place(4.94,-3,1);ball.launch({x:12,y:0,z:0});ball.speed=2;
  const rules={result:null,wall(){},floor(){},net(){},out(){}};
  new PhysicsWorld(new Court(),()=>{},()=>.1).step(ball,rules,1/120);
  assert.equal(ball.fenceContacts,1);assert.equal(ball.fenceRebound.deflected,true);
  assert.ok(ball.fenceRebound.age>0&&ball.fenceRebound.age<=1/120);
  const id=ball.shotId;
  ball.recordRebound('glass','y');ball.advance(ball.position,ball.velocity,.2);
  assert.equal(ball.rebound.material,'glass');assert.equal(ball.fenceRebound.material,'fence');
  assert.ok(ball.fenceRebound.age>=.2);assert.equal(ball.shotId,id);
  ball.launch(ball.velocity);assert.equal(ball.fenceRebound,null);assert.equal(ball.rebound,null);
  assert.equal(ball.glassContacts,0);assert.equal(ball.fenceContacts,0);
  ball.recordRebound('fence','x',true);ball.place(0,0,1);assert.equal(ball.fenceRebound,null);
});
