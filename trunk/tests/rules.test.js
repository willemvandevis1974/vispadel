import test from 'node:test';
import assert from 'node:assert/strict';
import Court from '../js/Court.js';
import Scoreboard from '../js/Scoreboard.js';
import RallyRules from '../js/RallyRules.js';

const players=[{id:0,team:0},{id:1,team:0},{id:2,team:1},{id:3,team:1}];
function rally(){const rules=new RallyRules(new Court(),new Scoreboard());rules.beginServe(players[0],2.5,2);rules.floor(-2,5);rules.hit(players[2],{y:5});return rules;}
function serve(){const rules=new RallyRules(new Court(),new Scoreboard());rules.beginServe(players[0],2.5,2);return rules;}
test('opponent glass and fence are legal only after the floor',()=>{
  for(const material of ['glass','fence']){
    const bad=rally();assert.equal(bad.wall(-5,-6,material).winner,0);
    const good=rally();assert.equal(good.floor(3,-8),null);assert.equal(good.wall(5,-8,material),null);assert.equal(good.hit(players[0],{y:-7}),null);
  }
});
test('second floor bounce loses the point, with glass between bounces',()=>{
  const rules=rally();rules.floor(2,-8);rules.wall(2,-10,'glass');rules.wall(5,-8,'glass');
  assert.equal(rules.bounces,1);assert.equal(rules.wallRebound,true);assert.equal(rules.floor(3,-7).winner,1);
  assert.deepEqual(rules.call, { kind: 'double-bounce',
    first: { x: 2, y: -8, z: Court.BALL_RADIUS }, position: { x: 3, y: -7, z: Court.BALL_RADIUS } });
});
test('own glass can be used as a return but own fence cannot',()=>{
  const good=rally();assert.equal(good.wall(2,10,'glass'),null);assert.equal(good.floor(2,-7),null);
  const bad=rally();assert.equal(bad.wall(5,3,'fence').winner,0);
});
test('floor on the hitting team’s side is a fault',()=>assert.equal(rally().floor(0,4).winner,0));
test('a failed net return reports the cause while a tape clip can remain live',()=>{
  const contact = { x: 1.2, y: 0, z: .6 };
  const failed=rally();failed.net(contact);assert.equal(failed.result,null);
  assert.deepEqual(failed.floor(0,4),{type:'point',winner:0,reason:'Ball hit the net'});
  assert.deepEqual(failed.call, { kind: 'net', position: contact });
  const netServe = serve(); netServe.net(contact); netServe.floor(0,-4);
  assert.deepEqual(netServe.call, { kind: 'net', position: contact });
  const clipped=rally();clipped.net();assert.equal(clipped.floor(0,-4),null);
  clipped.hit(players[0],{y:-4});
  assert.equal(clipped.floor(0,-4).reason,RallyRules.OWN_SIDE_BOUNCE,'The next stroke starts with fresh net history.');
  assert.equal(clipped.call.kind, 'floor');
});
test('same-team and double contacts lose, while alternate team contact resets bounce history',()=>{
  assert.equal(rally().hit(players[3],{y:3}).winner,0);
  assert.equal(rally().hit(players[2],{y:3}).winner,0);
  const good=rally();good.floor(0,-5);assert.equal(good.hit(players[0],{y:-5}),null);assert.equal(good.bounces,0);assert.equal(good.landed,false);
});
test('body and net touches lose the point',()=>{
  assert.equal(rally().body(players[0]).winner,1);assert.equal(rally().netTouch(players[2]).winner,0);
});
test('serve must land in the diagonal box, lines count in',()=>{
  for(const [x,y] of [[2,5],[-2,8],[-2,-5]])assert.equal(serve().floor(x,y).type,'fault');
  for(const [x,y] of [[-2,5],[0,6.95],[-5,2]])assert.equal(serve().floor(x,y),null);
});
test('serve receiver may not volley or be replaced by their partner',()=>{
  assert.equal(serve().hit(players[2],{y:3}).winner,0);
  const wrong=serve();wrong.floor(-2,5);assert.equal(wrong.hit(players[3],{y:5}).winner,0);
  const right=serve();right.floor(-2,5);assert.equal(right.hit(players[2],{y:5}),null);assert.equal(right.service,false);
});
test('serve into glass remains live; serve into fence is a fault even after net and correct bounce',()=>{
  const good=serve();good.floor(-2,5);assert.equal(good.wall(-5,7,'glass'),null);
  const bad=serve();bad.floor(-2,5);assert.equal(bad.wall(-5,5,'fence').type,'fault');
  const net=serve();net.net();net.floor(-2,5);assert.equal(net.wall(-5,5,'fence').type,'fault');
});
test('legal net serve is a let at attempted return or second bounce; bad net serve is a fault',()=>{
  const good=serve();good.net();assert.equal(good.floor(-2,5),null);assert.equal(good.hit(players[2],{y:5}).type,'let');
  const second=serve();second.net();second.floor(-2,5);assert.equal(second.floor(-2,6).type,'let');
  const bad=serve();bad.net();assert.equal(bad.floor(2,5).type,'fault');
});
test('ball touching a receiver wins a serve point, rather than charging the server a fault',()=>{
  assert.deepEqual(serve().body(players[2]),{type:'point',winner:0,reason:'Ball touched a fish'});
  assert.equal(serve().body(players[1]).type,'fault');
});
test('crossing the net too early loses, but reaching over for a ball returning after a bounce is legal',()=>{
  assert.equal(rally().hit(players[0],{y:1}).winner,1);
  const returned=rally();returned.floor(0,-2);assert.equal(returned.hit(players[0],{y:.3}),null);
});
test('out-of-court win depends on having first bounced in the opponent’s court',()=>{
  assert.equal(rally().out().winner,0);
  const good=rally();good.floor(0,-5);assert.equal(good.out().winner,1);
});
test('first terminal ruling cannot be overwritten by later physics contacts',()=>{
  const rules=rally();const result=rules.floor(0,5);rules.floor(0,-5);rules.wall(5,-8,'glass');rules.body(players[0]);rules.netTouch(players[1]);rules.out();assert.equal(rules.result,result);
});
