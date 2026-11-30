import test from 'node:test';
import assert from 'node:assert/strict';
import CourtView from '../js/CourtView.js';
import Camera from '../js/Camera.js';
import InputManager from '../js/InputManager.js';
import GamepadController from '../js/GamepadController.js';
import RemoteController from '../js/RemoteController.js';
import Settings from '../js/Settings.js';

test('keeping the team near is optional, persists, and rejects invalid stored choices',()=>{
  let saved;
  const settings=new Settings({getItem:()=>JSON.stringify({keepNear:true}),setItem:(_key,value)=>{saved=value;}});
  assert.equal(settings.get('keepNear'),true);settings.set('keepNear',false);
  assert.equal(JSON.parse(saved).keepNear,false);settings.set('keepNear','near');assert.equal(settings.get('keepNear'),false);
  assert.equal(new Settings({getItem:()=>JSON.stringify({keepNear:'true'})}).get('keepNear'),false);
});

test('the reversed camera projects a mirrored court identically and puts the far-end team near',()=>{
  for(const [width,height] of [[1440,768],[430,932],[844,390]])for(const follow of [false,true]){
    const view=new CourtView();view.update(true,1);
    const normal=new Camera(),reversed=new Camera(view);
    normal.resize(width,height);reversed.resize(width,height);
    normal.update({x:2,y:-6,z:3},10,false,follow);reversed.update({x:-2,y:6,z:3},10,false,follow);
    for(const x of [-5,0,5])for(const y of [-10,0,10])for(const z of [0,2,4]){
      const a=normal.project(x,y,z),b=reversed.project(-x,-y,z);
      assert.ok(Math.abs(a.x-b.x)<1e-7&&Math.abs(a.y-b.y)<1e-7&&Math.abs(a.scale-b.scale)<1e-7);
      assert.ok(b.x>=0&&b.x<=width&&b.y>=0&&b.y<=height);
    }
    assert.ok(reversed.project(0,8,0).y>reversed.project(0,0,0).y);
    assert.equal(view.update(false,1),true);assert.equal(reversed.viewSign,1);
  }
});

test('keyboard and touch directions follow the view while Space remains relative to the net',()=>{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  const view=new CourtView();view.update(true,1);
  const input=new InputManager(()=>{},()=>{},()=>true,view);input.enabled=true;input.stopToAim=true;
  const key=(type,code)=>{const event=new Event(type,{cancelable:true});Object.defineProperty(event,'code',{value:code});window.dispatchEvent(event);};
  key('keydown','ArrowUp');key('keydown','ArrowRight');
  const move=input.poll(.1,1).move;assert.ok(move.x<-.7&&move.y<-.7);
  key('keydown','Space');input.poll(.5,1);
  assert.equal(input.preview(1).type,'attack');assert.deepEqual(input.poll(.01,1).move,{x:0,y:0});
  key('keyup','Space');const shot=input.poll(.01,1).shot;assert.equal(shot.type,'attack');assert.ok(shot.aim.x<0&&shot.aim.y<0);
  input.reset();key('keydown','ArrowDown');key('keydown','Space');input.poll(.5,1);
  assert.equal(input.preview(1).type,'defense');input.reset();
  const stick=Object.assign(new EventTarget(),{setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),style:{setProperty(){}}});
  const button=()=>Object.assign(new EventTarget(),{setPointerCapture(){}});
  input.bindTouch(stick,{attack:button(),defense:button()});
  const pointer=new Event('pointerdown');Object.defineProperties(pointer,{clientX:{value:80},clientY:{value:20},pointerId:{value:1}});
  stick.dispatchEvent(pointer);const touch=input.poll(.1,1).move;assert.ok(touch.x<0&&touch.y<0);input.dispose();
});

test('local gamepad sticks follow the view and remote inputs remain in court coordinates',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[{connected:true,axes:[.6,-.8,.4,-.5],buttons:[]}]}});
  try{
    const pad=new GamepadController().sample({viewSign:-1},.1);
    assert.ok(pad.move.x<0&&pad.move.y<0&&pad.aim.x<0&&pad.aim.y<0);
    const remote=new RemoteController();remote.submit({sequence:1,move:{x:.6,y:.8},aim:{x:.4,y:.5}});
    assert.deepEqual(remote.sample({viewSign:-1},.1).move,{x:.6,y:.8});
  }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});
