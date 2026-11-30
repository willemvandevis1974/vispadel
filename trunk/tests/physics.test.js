import test from 'node:test';
import assert from 'node:assert/strict';
import Ball from '../js/Ball.js';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';
import PhysicsWorld from '../js/PhysicsWorld.js';

function setup(){const court=new Court(),score=new Scoreboard(),rules=new RallyRules(court,score),ball=new Ball();rules.beginServe({id:0,team:0},2.5,2);rules.floor(-2,5);rules.hit({id:2,team:1},{y:5});return{court,score,rules,ball,physics:new PhysicsWorld(court)};}
test('analytical trajectory solver lands at its intended point under underwater drag',()=>{
  for(const time of [.7,1.4,2.45]){
    const start={x:2,y:-7,z:1.2},target={x:-3,y:8,z:.034};
    const result=PhysicsWorld.trajectory(start,PhysicsWorld.solve(start,target,time),time).position;
    for(const axis of ['x','y','z'])assert.ok(Math.abs(result[axis]-target[axis])<1e-9);
  }
});
test('horizontal ball speed visibly decreases through the water',()=>{
  const result=PhysicsWorld.trajectory({x:0,y:0,z:3},{x:4,y:12,z:5},1);
  assert.ok(result.velocity.y<9);assert.ok(result.velocity.x<3);
});
test('back glass reverses the ball after a legal first floor bounce',()=>{
  const {ball,rules,physics}=setup();rules.floor(2,-8);ball.place(2,-9.94,1.5);ball.launch({x:0,y:-12,z:1});physics.step(ball,rules,1/120);
  assert.ok(ball.velocity.y>0);assert.equal(rules.result,null);assert.equal(rules.wallRebound,true);
});
test('side glass and fence return a ball with distinct restitution',()=>{
  const results=[];
  for(const y of [-8,-3]){const {ball,rules,physics}=setup();rules.floor(0,-5);ball.place(4.94,y,1);ball.launch({x:12,y:0,z:0});physics.step(ball,rules,1/120);assert.ok(ball.velocity.x<0);results.push(Math.abs(ball.velocity.x));}
  assert.ok(results[0]>results[1]*1.4);
});
test('net collision prevents a low shot tunnelling through',()=>{
  const {ball,rules,physics}=setup();ball.place(0,.06,.5);ball.launch({x:0,y:-20,z:0});physics.step(ball,rules,1/120);
  assert.ok(ball.y>0);assert.ok(ball.velocity.y>0);
});
test('a ball above the net crosses without changing direction',()=>{
  const {ball,rules,physics}=setup();ball.place(0,.06,1.5);ball.launch({x:0,y:-20,z:0});physics.step(ball,rules,1/120);
  assert.ok(ball.y<0);assert.ok(ball.velocity.y<0);
});
test('a legal floor bounce loses energy and a second bounce ends play',()=>{
  const {ball,rules,physics}=setup();ball.place(0,-5,.04);ball.launch({x:0,y:-1,z:-5});physics.step(ball,rules,1/120);
  assert.ok(ball.velocity.z>0&&ball.velocity.z<4);assert.equal(rules.bounces,1);
  for(let i=0;i<180&&!rules.result;i++)physics.step(ball,rules,1/120);
  assert.equal(rules.result.winner,1);assert.equal(ball.active,false);
});
test('out over the wall wins only after a correct bounce',()=>{
  const {ball,rules,physics}=setup();rules.floor(0,-5);ball.place(4.96,-5,3.4);ball.launch({x:10,y:0,z:0});physics.step(ball,rules,1/120);
  assert.equal(rules.result.winner,1);
});
test('prediction stops at the second bounce instead of allowing a third bounce',()=>{
  const {ball,physics}=setup();ball.place(0,-4,.7);ball.launch({x:0,y:-1,z:-.5});
  const path=physics.predict(ball,-1,3,1);
  assert.ok(path.length>0);assert.ok(path.every(point=>point.bounces===1));
});
