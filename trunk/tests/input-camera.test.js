import test from 'node:test';
import assert from 'node:assert/strict';
import InputManager from '../js/InputManager.js';
import Camera from '../js/Camera.js';
import GameLayout from '../js/GameLayout.js';

function inputHarness(){
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  let toggles=0,interrupts=0;
  const input=new InputManager(()=>toggles++,()=>interrupts++);input.enabled=true;
  const key=(type,code)=>{const event=new Event(type,{cancelable:true});Object.defineProperty(event,'code',{value:code});window.dispatchEvent(event);};
  return{input,key,counts:()=>({toggles,interrupts})};
}
test('hit commands are emitted on release with measured charge and are consumed exactly once',()=>{
  const {input,key}=inputHarness();key('keydown','Space');
  for(let i=0;i<60;i++)assert.equal(input.poll(1/120).shot,null);
  key('keyup','Space');const command=input.poll(1/120);assert.equal(command.shot.type,'neutral');assert.ok(Math.abs(command.shot.charge-.5)<1e-8);
  assert.equal(input.poll(1/120).shot,null);input.dispose();
});
test('Space direction chooses intent relative to the net at both ends while keeping movement active',()=>{
  for(const end of [-1,1])for(const [keyName,y] of [['ArrowUp',1],['ArrowDown',-1],['KeyW',1],['KeyS',-1],['ArrowLeft',0],[null,0]]){
    const {input,key}=inputHarness();if(keyName)key('keydown',keyName);key('keydown','Space');
    const held=input.poll(.5,end),expected=y===0?'neutral':y*end>0?'defense':'attack';
    assert.equal(input.preview(end).type,expected);assert.equal(held.move.y,y);
    key('keyup','Space');assert.equal(input.poll(.01,end).shot.type,expected);input.dispose();
  }
});
test('Space uses release-time direction and aim rather than the direction when charging started or next frame ran',()=>{
  const {input,key}=inputHarness();key('keydown','Space');key('keydown','ArrowDown');input.poll(.6);
  assert.equal(input.preview().type,'defense');
  key('keyup','ArrowDown');assert.equal(input.preview().type,'neutral');
  key('keydown','ArrowUp');key('keydown','ArrowRight');assert.equal(input.preview().type,'attack');
  key('keyup','Space');key('keyup','ArrowUp');key('keyup','ArrowRight');key('keydown','ArrowDown');
  const command=input.poll(.01);
  assert.equal(command.shot.type,'attack');assert.ok(command.shot.aim.x>.7&&command.shot.aim.y>.7);
  assert.equal(command.move.y,-1);assert.equal(command.shot.charge,.6);input.dispose();
});
test('Shift cannot charge, swing or override a directional Space shot',()=>{
  for(const code of ['ShiftLeft','ShiftRight'])for(const stopToAim of [false,true]){
    const {input,key}=inputHarness();input.stopToAim=stopToAim;
    key('keydown',code);input.poll(.5);assert.equal(input.charge,0);assert.equal(input.preview(),null);
    key('keyup',code);assert.equal(input.poll(.01).shot,null);
    key('keydown','Space');key('keydown','ArrowUp');input.poll(.6);
    key('keydown',code);assert.equal(input.preview().type,'attack');
    key('keyup',code);assert.equal(input.poll(.01).shot,null);
    key('keyup','Space');assert.equal(input.poll(.01).shot.type,'attack');
    assert.equal(input.poll(.01).shot,null);input.dispose();
  }
});
test('touch attack and defense remain explicit buttons independent of movement',()=>{
  const {input}=inputHarness();input.stopToAim=true;
  const target=()=>Object.assign(new EventTarget(),{setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),style:{setProperty(){}}});
  const stick=target(),attack=target(),defense=target();input.bindTouch(stick,{attack,defense});
  for(const [button,type] of [[attack,'attack'],[defense,'defense']]){
    button.dispatchEvent(new Event('pointerdown',{cancelable:true}));input.poll(.5);
    button.dispatchEvent(new Event('pointerup'));assert.equal(input.poll(.01).shot.type,type);
  }
  attack.dispatchEvent(new Event('pointerdown'));input.poll(.2);attack.dispatchEvent(new Event('pointercancel'));
  assert.equal(input.poll(.01).shot,null);assert.equal(input.preview(),null);input.dispose();
});
test('stop-and-aim uses already-held direction keys immediately and freezes through the release command',()=>{
  const {input,key}=inputHarness();input.stopToAim=true;
  key('keydown','KeyW');assert.equal(input.poll(.1).move.y,1);
  key('keydown','Space');input.poll(.5);
  assert.equal(input.preparing,true);assert.equal(input.preview().type,'attack');
  key('keydown','KeyW'); // Browser key repeat must keep the selected attack.
  assert.equal(input.preview().type,'attack');
  key('keyup','KeyW');key('keydown','KeyW');key('keydown','ArrowRight');
  const held=input.poll(.1);assert.equal(held.planted,true);assert.deepEqual(held.move,{x:0,y:0});
  assert.equal(input.preview().type,'attack');assert.ok(held.aim.x>.7&&held.aim.y>.7);
  key('keyup','Space');key('keyup','KeyW');key('keydown','KeyS');
  const release=input.poll(.01);assert.equal(release.planted,true);assert.deepEqual(release.move,{x:0,y:0});
  assert.equal(release.shot.type,'attack');assert.ok(release.shot.aim.x>.7&&release.shot.aim.y>.7);
  assert.ok(Math.abs(release.shot.charge-.6)<1e-8);assert.equal(input.preparing,false);
  const resumed=input.poll(.01);assert.ok(resumed.move.y<0);assert.equal(resumed.shot,null);input.dispose();
});
test('stop-and-aim directions select attack, defense and neutral at both ends without movement',()=>{
  for(const end of [-1,1])for(const [direction,y] of [['KeyW',1],['KeyS',-1],['KeyA',0],[null,0]]){
    const {input,key}=inputHarness();input.stopToAim=true;key('keydown','Space');
    if(direction)key('keydown',direction);
    const held=input.poll(.6,end),type=y===0?'neutral':y*end>0?'defense':'attack';
    assert.deepEqual(held.move,{x:0,y:0});assert.equal(input.preview(end).type,type);
    key('keyup','Space');assert.equal(input.poll(.01,end).shot.type,type);input.dispose();
  }
});
test('held vertical directions always select attack or defense with either diagonal and either key order',()=>{
  for(const end of [-1,1])for(const vertical of ['ArrowUp','ArrowDown','KeyW','KeyS'])
  for(const horizontal of [null,'ArrowLeft','ArrowRight','KeyA','KeyD'])for(const beforeSpace of [false,true]){
    const {input,key}=inputHarness();input.stopToAim=true;
    if(beforeSpace){key('keydown',vertical);if(horizontal)key('keydown',horizontal);}
    key('keydown','Space');
    if(!beforeSpace){key('keydown',vertical);if(horizontal)key('keydown',horizontal);}
    const y=['ArrowUp','KeyW'].includes(vertical)?1:-1,type=y*end>0?'defense':'attack';
    const held=input.poll(.6,end);assert.deepEqual(held.move,{x:0,y:0});assert.equal(held.planted,true);
    assert.equal(input.preview(end).type,type,JSON.stringify({end,vertical,horizontal,beforeSpace}));
    key('keyup','Space');const shot=input.poll(.01,end).shot;
    assert.equal(shot.type,type);assert.ok(shot.aim.y*y>0);input.dispose();
  }
});
test('focus loss and changing Space controls cancel preparation without releasing a shot',()=>{
  for(const cancel of ['blur','toggle','reset']){
    const {input,key}=inputHarness();input.stopToAim=true;
    key('keydown','Space');key('keydown','KeyW');input.poll(.6);
    if(cancel==='blur')window.dispatchEvent(new Event('blur'));
    else if(cancel==='toggle')input.stopToAim=false;
    else input.reset();
    assert.equal(input.preparing,false);assert.equal(input.preview(),null);
    key('keyup','Space');assert.equal(input.poll(.01).shot,null);
    key('keydown','KeyD');assert.equal(input.poll(.01).move.x,1);input.dispose();
  }
});
test('stop-and-aim leaves serve placement active',()=>{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  const input=new InputManager(()=>{},()=>{},()=>false);input.enabled=true;input.stopToAim=true;
  const key=(type,code)=>{const event=new Event(type,{cancelable:true});Object.defineProperty(event,'code',{value:code});window.dispatchEvent(event);};
  key('keydown','KeyD');key('keydown','Space');assert.equal(input.poll(.5).move.x,1);
  assert.equal(input.preparing,false);key('keyup','Space');assert.equal(input.poll(.01).shot.type,'neutral');
  input.dispose();
});
test('visible focus loss clears held input without interrupting play',()=>{
  const {input,key,counts}=inputHarness();key('keydown','KeyW');key('keydown','Space');input.poll(.2);
  window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('blur'));
  assert.deepEqual(counts(),{toggles:0,interrupts:0});assert.equal(input.charge,0);assert.deepEqual(input.poll(.1),{move:{x:0,y:0},aim:{x:0,y:0},shot:null});
  key('keyup','Space');assert.equal(input.poll(.1).shot,null);input.dispose();
});
test('hidden tabs request a pause and clear held input; returning does not toggle pause',()=>{
  const {input,key,counts}=inputHarness();key('keydown','KeyW');key('keydown','Space');input.poll(.2);
  document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(counts(),{toggles:0,interrupts:2});assert.equal(input.charge,0);assert.deepEqual(input.poll(.1),{move:{x:0,y:0},aim:{x:0,y:0},shot:null});
  document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(counts(),{toggles:0,interrupts:2});input.dispose();
});
test('Escape toggles pause once per press',()=>{
  const {input,key,counts}=inputHarness();key('keydown','Escape');key('keyup','Escape');
  assert.deepEqual(counts(),{toggles:1,interrupts:0});input.dispose();
});
test('diagonal movement is bounded and releasing movement reaches neutral',()=>{
  const {input,key}=inputHarness();key('keydown','KeyW');key('keydown','KeyD');const move=input.poll(.1).move;
  assert.ok(Math.abs(Math.hypot(move.x,move.y)-1)<1e-8);key('keyup','KeyW');key('keyup','KeyD');assert.deepEqual(input.poll(.1).move,{x:0,y:0});input.dispose();
});
test('camera keeps all enclosure corners in frame across desktop, portrait, landscape, and landing views',()=>{
  for(const [width,height]of [[1920,1080],[1440,960],[430,932],[844,390]])for(const landing of [false,true]){
    const camera=new Camera();camera.resize(width,height);camera.update({x:4,y:8,z:5},10,landing);
    for(const x of [-5,5])for(const y of [-10,10])for(const z of [0,4]){
      const p=camera.project(x,y,z);assert.ok(p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height,JSON.stringify({width,height,landing,p}));
    }
  }
});

test('playing camera fills the available height and keeps the enclosure clear of the side information',()=>{
  for(const [width,height] of [[1920,1080],[1440,768],[1024,768],[844,390]])for(const follow of [false,true]){
    const camera=new Camera();camera.resize(width,height);
    camera.update({x:4,y:9,z:5},10,false,follow);
    const {viewport:area}=GameLayout.measure(width,height),points=[];
    for(const x of [-5.6,5.6])for(const y of [-10.6,10.6])for(const z of [0,4.2]){
      const p=camera.project(x,y,z);points.push(p);
      assert.ok(p.x>=area.x-.1&&p.x<=area.x+area.width+.1&&p.y>=area.y-.1&&p.y<=area.y+area.height+.1,
        JSON.stringify({width,height,follow,p,area}));
    }
    if(width===1440)assert.ok(Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))>height*.92);
  }
});
