import test from 'node:test';
import assert from 'node:assert/strict';
import Scoreboard from '../js/Scoreboard.js';

const game = (score, team) => { let event; for (let i=0;i<4;i++) event=score.award(team); return event; };
test('traditional scoring, repeated deuce, advantage, and game', () => {
  const score=new Scoreboard();
  assert.equal(score.pointText(0),'0'); score.award(0); assert.equal(score.pointText(0),'15');
  score.award(0); assert.equal(score.pointText(0),'30'); score.award(0); assert.equal(score.pointText(0),'40');
  for(let i=0;i<3;i++)score.award(1);
  for(let i=0;i<8;i++){score.award(0);assert.equal(score.pointText(0),'AD');score.award(1);assert.equal(score.pointText(0),'40');}
  score.award(1);assert.equal(score.pointText(1),'AD');const event=score.award(1);
  assert.equal(event.game,true);assert.deepEqual(score.games,[0,1]);assert.deepEqual(score.points,[0,0]);
});
test('four-player serving order alternates teams and partners',()=>{
  const score=new Scoreboard();const order=[];
  for(let i=0;i<8;i++){order.push(score.server);game(score,i%2);}
  assert.deepEqual(order,[0,2,1,3,0,2,1,3]);
});
test('service box alternates every point including deuce',()=>{
  const score=new Scoreboard();
  for(let i=0;i<12;i++){assert.equal(score.serveRight,i%2===0);score.award(i%2);}
});
test('end changes after odd games',()=>{
  const score=new Scoreboard();assert.equal(score.end(0),-1);
  assert.equal(game(score,0).changeEnds,true);assert.equal(score.end(0),1);
  assert.equal(game(score,1).changeEnds,undefined);assert.equal(score.end(0),1);
  assert.equal(game(score,0).changeEnds,true);assert.equal(score.end(0),-1);
});
test('6–0 set, 7–5 set, and best of three match',()=>{
  const score=new Scoreboard();for(let i=0;i<6;i++)game(score,0);
  assert.deepEqual(score.sets,[1,0]);assert.deepEqual(score.history,[[6,0]]);assert.equal(score.winner,null);
  for(let i=0;i<10;i++)game(score,i%2);game(score,0);const event=game(score,0);
  assert.equal(event.match,true);assert.equal(score.winner,0);assert.deepEqual(score.history,[[6,0],[7,5]]);
  score.award(1);assert.deepEqual(score.sets,[2,0]);
});
test('tie-break serving order, end changes, extended win-by-two, and next-set server',()=>{
  const score=new Scoreboard();for(let i=0;i<12;i++)game(score,i%2);
  assert.equal(score.tieBreak,true);assert.deepEqual(score.games,[6,6]);
  const servers=[];const initialEnd=score.end(0);
  for(let i=0;i<12;i++){servers.push(score.server);score.award(i%2);if(i===5)assert.equal(score.end(0),-initialEnd);}
  assert.deepEqual(servers,[0,2,2,1,1,3,3,0,0,2,2,1]);
  assert.equal(score.tieBreak,true);score.award(0);assert.equal(score.tieBreak,true);score.award(0);
  assert.equal(score.tieBreak,false);assert.deepEqual(score.history,[[7,6]]);assert.equal(score.server,2);
});
test('arcade is to 11 with two clear points and rotates serve',()=>{
  const score=new Scoreboard('arcade');assert.equal(score.server,0);
  score.award(0);assert.equal(score.server,0);score.award(1);assert.equal(score.server,2);
  for(let i=0;i<18;i++)score.award(i%2);
  assert.deepEqual(score.points,[10,10]);const previous=score.server;
  score.award(0);assert.equal(score.winner,null);assert.notEqual(score.server,previous);
  score.award(1);score.award(1);assert.equal(score.winner,null);score.award(1);assert.equal(score.winner,1);
});
