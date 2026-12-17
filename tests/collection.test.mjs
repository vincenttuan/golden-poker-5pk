import test from 'node:test';import assert from 'node:assert/strict';
import {collectionTiming,animateCollection,withCollectionFeedback} from '../dist/collection.js';
function clock(){let callback,id=0;return {requestFrame:cb=>{callback=cb;return ++id;},cancelFrame:()=>{callback=null;},step:t=>{const cb=callback;callback=null;cb?.(t);},active:()=>!!callback};}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
test('collection uses five increasing rates and caps visual duration at 3.2 seconds',()=>{
 for(const [amount,speed] of [[1,1],[50,1],[51,2],[150,2],[151,3],[300,3],[301,4],[500,4],[501,5],[1e9,5]]){
  const timing=collectionTiming(amount);assert.equal(timing.speed,speed);assert.ok(timing.duration>=480&&timing.duration<=3200);
 }
});
test('all tiers conserve points, never overshoot and end at exact credits',async()=>{
 for(const amount of [1,5,10,50,100,250,500,10000,1e9]){
  const c=clock(),steps=[];const done=animateCollection({amount,credits:900,onStep:s=>steps.push(s),...c});
  for(let t=0;c.active()&&t<=3300;t+=16)c.step(t);await done;
  assert.deepEqual(steps.at(-1),{win:0,credits:900+amount});
  for(let i=0;i<steps.length;i++){const s=steps[i];assert.equal(s.win+s.credits,900+amount);assert.ok(Number.isSafeInteger(s.win)&&s.win>=0);if(i)assert.ok(s.win<steps[i-1].win);}
  if(amount>=5)assert.deepEqual(steps.slice(-5).map(s=>s.win),[4,3,2,1,0]);
 }
});
test('large frame delay finishes instead of stretching the counting wait',async()=>{
 const c=clock(),steps=[];const done=animateCollection({amount:10000,credits:0,onStep:s=>steps.push(s),...c});
 c.step(0);c.step(9000);await done;assert.equal(steps.at(-1).credits,10000);assert.equal(c.active(),false);
});
test('aborting stops frames and cannot emit late balance previews',async()=>{
 const c=clock(),controller=new AbortController(),steps=[];
 const done=animateCollection({amount:1000,credits:100,onStep:s=>steps.push(s),signal:controller.signal,...c});
 c.step(0);c.step(100);controller.abort();await done;const length=steps.length;c.step(9000);assert.equal(steps.length,length);assert.equal(c.active(),false);assert.ok(steps.at(-1).win>0);
});
test('animation and server confirmation run together; slow server remains pending',async()=>{
 const server=deferred(),visual=deferred();let finished=false,waiting=false;
 const result=withCollectionFeedback({confirm:()=>server.promise,animate:()=>visual.promise,onWaiting:()=>{waiting=true;}}).then(v=>{finished=true;return v;});
 visual.resolve();await new Promise(resolve=>setImmediate(resolve));assert.equal(waiting,true);assert.equal(finished,false);
 server.resolve({credits:200});assert.deepEqual(await result,{credits:200});
});
test('fast server cannot skip the visible count, and animation never mutates server result',async()=>{
 const visual=deferred(),saved={credits:200};let finished=false;
 const result=withCollectionFeedback({confirm:()=>saved,animate:()=>visual.promise}).then(v=>{finished=true;return v;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(finished,false);visual.resolve();assert.equal(await result,saved);assert.deepEqual(saved,{credits:200});
});
test('rejected collection cancels animation and propagates failure for balance restore',async()=>{
 const failure=new Error('conflict');let aborted=false,waiting=false;
 await assert.rejects(withCollectionFeedback({confirm:()=>Promise.reject(failure),animate:signal=>new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve();},{once:true})),onWaiting:()=>{waiting=true;}}),failure);
 assert.equal(aborted,true);assert.equal(waiting,false);
});
