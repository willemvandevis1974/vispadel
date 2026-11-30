import test from 'node:test';
import assert from 'node:assert/strict';
import BallRenderer from '../js/BallRenderer.js';
import Camera from '../js/Camera.js';
import Ball from '../js/Ball.js';

function view() {
  const camera=new Camera();camera.resize(1440,768);camera.update({x:0,y:0,z:1},10,false,false);
  return new BallRenderer(camera);
}

test('ball size varies continuously with camera depth and height, without changing physical ball state',()=>{
  const renderer=view(),ball=new Ball();ball.place(0,-8,1);
  const before=ball.snapshot(),near=renderer.radiusAt(ball.position),far=renderer.radiusAt({x:0,y:8,z:1});
  assert.ok(near>far*1.8);
  let previous=0;
  for(let y=9;y>=-9;y-=.1){
    const size=renderer.radiusAt({x:0,y,z:1});assert.ok(size>previous);previous=size;
  }
  assert.ok(renderer.radiusAt({x:0,y:-8,z:4})>near);
  assert.deepEqual(ball.snapshot(),before);
});

test('bubble wake freezes on pause, fades by elapsed time, and clears on placement and new shots',()=>{
  const renderer=view(),ball=new Ball();ball.place(0,-4,2);ball.launch({x:0,y:2,z:0});
  let segments=0;
  const gradient={addColorStop(){}};
  const ctx=new Proxy({createRadialGradient:()=>gradient,arc(){if(ctx.strokeStyle.startsWith('rgba(195,240,235,'))segments++;}}, {get:(object,key)=>object[key]??(()=>{})});
  for(let i=0;i<6;i++){
    ball.advance({x:0,y:-4+i*.2,z:2},{x:0,y:2,z:0},1/60);renderer.update(ball,1/60);
  }
  renderer.draw(ctx,ball);assert.ok(segments>0);const before=segments;segments=0;
  renderer.update(ball,0);renderer.draw(ctx,ball);assert.equal(segments,before);
  segments=0;renderer.update(ball,.5);renderer.draw(ctx,ball);assert.equal(segments,0);
  ball.place(2,5,2);renderer.update(ball,0);segments=0;renderer.draw(ctx,ball);assert.equal(segments,0);
  ball.launch({x:0,y:-2,z:0});renderer.update(ball,1/60);
  ball.advance({x:2,y:4.5,z:2},{x:0,y:-2,z:0},1/60);renderer.update(ball,1/60);
  ball.launch({x:1,y:0,z:1});renderer.update(ball,1/60);segments=0;renderer.draw(ctx,ball);assert.equal(segments,0);
});
