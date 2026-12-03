import Game from '../../js/Game.js';
import Settings from '../../js/Settings.js';

export default function harness({width=1200,height=800,touch=false,settings=new Settings(null),canvasMethods={}}={}){
  let callback,time=100;
  globalThis.window=new EventTarget();window.devicePixelRatio=1;
  window.matchMedia=()=>({matches:touch});
  globalThis.document=new EventTarget();
  globalThis.Image=class { complete=false; };
  globalThis.ResizeObserver=class { observe(){} disconnect(){} };
  globalThis.requestAnimationFrame=next=>{callback=next;return 1;};
  globalThis.cancelAnimationFrame=()=>{};
  const gradient={addColorStop(){}};
  const context=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,...canvasMethods},{get:(target,key)=>target[key]||(()=>{})});
  const canvas={clientWidth:width,clientHeight:height,getContext:()=>context};
  const game=new Game(canvas,settings);
  return{game,settings,
    key(type,code){const event=new Event(type,{cancelable:true});Object.defineProperty(event,'code',{value:code});window.dispatchEvent(event);},
    advance(seconds,onFrame){for(let i=0;i<Math.ceil(seconds*20);i++){time+=50;callback(time);onFrame?.();}}};
}
