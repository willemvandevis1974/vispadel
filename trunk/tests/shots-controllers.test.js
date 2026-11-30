import test from 'node:test';
import assert from 'node:assert/strict';
import ShotSelector from '../js/ShotSelector.js';
import Ball from '../js/Ball.js';
import RemoteController from '../js/RemoteController.js';
import Settings from '../js/Settings.js';

function shot({z=1,wall=false,bounces=1,charge=.1,type='attack',aim={x:0,y:0},y=-5,bounceAge=.5,x=.5,playerX=0}={}){
  const ball=new Ball();ball.place(x,y,z);
  const context={x:ball.x,y:ball.y,z:ball.z,position:ball.position,bounceAge};
  return new ShotSelector(1).choose({x:playerX,y,speed:0},context,{wallRebound:wall,bounces},{type,charge,aim},-1);
}
test('shot selection distinguishes all primary padel strokes by actual context',()=>{
  const cases=[ [{},'Forehand'],[{x:-.5},'Backhand'],[{bounces:0},'Volley'],[{z:.35,bounceAge:.1},'Half-volley'],
    [{z:2.3},'Bandeja'],[{z:2.3,aim:{x:.7,y:0}},'Víbora'],[{z:2.3,charge:.6},'Smash'],[{z:2.3,wall:true},'Bajada'],
    [{type:'defense',charge:.5},'Lob'],[{type:'defense',y:-3},'Chiquita'],[{type:'defense',charge:.8,y:-9,aim:{x:0,y:-1}},'Contrapared'],
    [{z:2.3,charge:.3,aim:{x:.85,y:0}},'Rulo'],[{z:2.3,type:'defense',aim:{x:.8,y:0}},'Gancho'],
    [{type:'defense',y:-1.2},'Dejada'],[{type:'defense',y:-1.2,wall:true},'Dormilona'] ];
  for(const [context,name]of cases)assert.equal(shot(context).name,name);
});
test('neutral holds stay controlled at every charge, including high balls and glass rebounds',()=>{
  for(const charge of [.1,.4,.9])for(const wall of [false,true])for(const aim of [{x:0,y:0},{x:1,y:0}]){
    const high=shot({z:2.5,type:'neutral',charge,wall,aim});assert.equal(high.name,'Bandeja');assert.equal(high.family,'neutral');
    assert.equal(shot({type:'neutral',charge,wall,aim}).name,'Forehand');
    assert.equal(shot({type:'neutral',charge,bounces:0,wall,aim}).name,'Volley');
  }
  assert.ok(Math.abs(shot({z:2.5,type:'neutral',charge:.9}).velocity.y)>Math.abs(shot({z:2.5,type:'neutral',charge:.1}).velocity.y));
});
test('backward defense lobs normally and only uses own glass with deliberate power near the back wall',()=>{
  for(const y of [-3,-7,-8.4])assert.equal(shot({type:'defense',charge:.9,y,aim:{x:0,y:-1}}).name,'Lob');
  for(const charge of [.4,.64])assert.equal(shot({type:'defense',charge,y:-9,aim:{x:0,y:-1}}).name,'Lob');
  assert.equal(shot({type:'defense',charge:.8,y:-9,aim:{x:0,y:-1}}).name,'Contrapared');
  assert.equal(shot({type:'defense',charge:.8,y:-9,aim:{x:0,y:1}}).name,'Lob');
});
test('all overhead strokes remain available with keyboard diagonal aim',()=>{
  const aim={x:Math.SQRT1_2,y:Math.SQRT1_2};
  assert.equal(shot({z:2.5,aim,charge:.1}).name,'Víbora');
  assert.equal(shot({z:2.5,aim,charge:.3}).name,'Rulo');
  assert.equal(shot({z:2.5,aim,charge:.7}).name,'Smash');
  assert.equal(shot({z:2.5,aim,charge:.1,wall:true}).name,'Bajada');
  assert.equal(shot({z:2.5,type:'defense',aim:{x:Math.SQRT1_2,y:-Math.SQRT1_2}}).name,'Gancho');
});
test('lob rises higher than drive; smash and bajada travel faster downward',()=>{
  const lob=shot({type:'defense',charge:.6}),drive=shot();assert.ok(lob.velocity.z>drive.velocity.z);
  const smash=shot({z:2.5,charge:.7}),bandeja=shot({z:2.5});
  assert.ok(Math.abs(smash.velocity.y)>Math.abs(bandeja.velocity.y));assert.ok(smash.velocity.z<bandeja.velocity.z);
});
test('assistance presets have strictly increasing reach and aim assistance',()=>{
  const {precise,balanced}=ShotSelector.ASSISTANCE;
  assert.ok(precise.reach<balanced.reach);
  assert.ok(precise.aimAssist<balanced.aimAssist);
});
test('remote controller rejects stale commands and bounds untrusted movement',()=>{
  const controller=new RemoteController();assert.equal(controller.submit({sequence:4,move:{x:5,y:5},shot:{type:'attack',charge:9}}),true);
  assert.equal(controller.submit({sequence:3,move:{x:-1,y:0}}),false);
  const first=controller.sample({},.01);assert.ok(Math.hypot(first.move.x,first.move.y)<=1.00000001);assert.equal(first.shot.charge,1);
  assert.equal(controller.sample({},.01).shot,null);assert.deepEqual(controller.sample({},.4).move,{x:0,y:0});
});
test('remote players can explicitly select a neutral shot',()=>{
  const controller=new RemoteController();controller.submit({sequence:1,shot:{type:'neutral',charge:.9}});
  assert.equal(controller.sample({},.01).shot.type,'neutral');assert.equal(controller.sample({},.01).shot,null);
});
test('settings validate persisted values and safely tolerate blocked storage',()=>{
  const storage={getItem:()=>JSON.stringify({mode:'nonsense',assistance:'precise',volume:99}),setItem(){throw Error('blocked');}};
  const settings=new Settings(storage);assert.equal(settings.get('mode'),'arcade');assert.equal(settings.get('assistance'),'precise');assert.equal(settings.get('volume'),.65);
  settings.set('assistance','balanced');assert.equal(settings.get('assistance'),'balanced');settings.set('mode','bad');assert.equal(settings.get('mode'),'arcade');
});
test('saved Relaxed assistance falls back to Balanced and preserves other preferences',()=>{
  let saved=JSON.stringify({assistance:'relaxed',aiDifficulty:'hard',bodyHits:true,volume:.4});
  const storage={getItem:()=>saved,setItem:(_key,value)=>{saved=value;}};
  const settings=new Settings(storage);
  assert.equal(settings.get('assistance'),'balanced');assert.equal(settings.get('aiDifficulty'),'hard');
  assert.equal(settings.get('bodyHits'),true);assert.equal(settings.get('volume'),.4);
  settings.set('sound',false);assert.equal(JSON.parse(saved).assistance,'balanced');
  settings.set('assistance','precise');settings.set('assistance','relaxed');
  assert.equal(new Settings(storage).get('assistance'),'precise');
});
test('body-hit faults default off, persist their toggle and reject invalid settings',()=>{
  let saved=null;
  const storage={getItem:()=>saved,setItem:(_key,value)=>{saved=value;}};
  const settings=new Settings(storage);assert.equal(settings.get('bodyHits'),false);
  settings.set('bodyHits',false);assert.equal(new Settings(storage).get('bodyHits'),false);
  settings.set('bodyHits','true');assert.equal(settings.get('bodyHits'),false);
  settings.set('bodyHits',true);assert.equal(new Settings(storage).get('bodyHits'),true);
});
test('retired movement and camera preferences are ignored when loading and saving',()=>{
  let saved=JSON.stringify({stopToAim:false,camera:'fixed',bodyHits:false,keepNear:true});
  const storage={getItem:()=>saved,setItem:(_key,value)=>{saved=value;}};
  const settings=new Settings(storage);
  assert.equal(settings.get('stopToAim'),undefined);assert.equal(settings.get('camera'),undefined);
  assert.equal(settings.get('bodyHits'),false);assert.equal(settings.get('keepNear'),true);
  settings.set('stopToAim',false);settings.set('camera','fixed');settings.set('volume',.5);
  assert.ok(!('stopToAim' in JSON.parse(saved)));assert.ok(!('camera' in JSON.parse(saved)));
});
