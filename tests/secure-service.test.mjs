import test from 'node:test';import assert from 'node:assert/strict';
import {ScriptGameService} from '../dist/secure-service.js';import {initializeRecord} from '../server/game.js';
function fixture(fetcher,timeout=50){
  const saved=initializeRecord(null,1).public,listeners=new Map(),values=new Map(),user={uid:'tester',getIdToken:async()=>'test-token'};
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const api={ref:(_,p)=>p,onValue:(p,cb)=>{listeners.set(p,cb);queueMicrotask(()=>cb({val:()=>p==='serviceStatus'?{gameEnabled:true,apiUrl:'https://script.google.com/macros/s/test/exec'}:saved}));return ()=>listeners.delete(p);}};
  const service=new ScriptGameService(api,{},user,{fetcher,storage,timeout});
  const emit=s=>listeners.get('accounts/tester/public')({val:()=>s});return {service,emit,saved,storage};
}
test('native fetch is invoked with the browser global receiver',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async function(){assert.equal(this,globalThis);return {ok:true,json:async()=>({ok:false,error:{code:'conflict',message:'checked'}})};};
  const f=fixture(undefined);
  try{await f.service.load();await assert.rejects(f.service.execute('deal',{},0),{code:'conflict'});}
  finally{globalThis.fetch=original;f.service.dispose();}
});
test('realtime receipt returns before delayed HTTP with no speculative balance',async()=>{
  const f=fixture(()=>new Promise(()=>{}));await f.service.load();const promise=f.service.execute('deal',{},0);assert.equal(f.service.latest.credits,1000);
  const id=f.service.pending.requestId;f.emit({...f.saved,credits:990,revision:1,receipts:{[id]:1}});
  assert.equal((await promise).credits,990);assert.equal(f.service.pending,null);f.service.dispose();
});
test('timeout retains exact command and retry cannot issue a new debit',async()=>{
  const bodies=[];const f=fixture(async(_u,o)=>{bodies.push(JSON.parse(o.body).command);return new Promise(()=>{});},5);
  await f.service.load();await assert.rejects(f.service.execute('deal',{},0),{code:'timeout'});const first={...f.service.pending};
  const pending=f.service.execute('daily',{},99);await new Promise(r=>setTimeout(r,0));
  f.emit({...f.saved,credits:990,revision:1,receipts:{[first.requestId]:1}});await pending;assert.deepEqual(bodies.filter(c=>c.action!=='init'),[first,first]);f.service.dispose();
});
test('late HTTP/old snapshots cannot rewind another-tab state',async()=>{
  let resolve;const f=fixture(()=>new Promise(r=>resolve=r));await f.service.load();const promise=f.service.execute('deal',{},0);await new Promise(r=>setTimeout(r,0));
  const id=f.service.pending.requestId;f.emit({...f.saved,credits:990,revision:1,receipts:{[id]:1}});await promise;
  f.emit({...f.saved,credits:1300,revision:3});resolve({ok:true,json:async()=>({ok:true,state:{...f.saved,credits:990,revision:1}})});
  await new Promise(r=>setTimeout(r,0));assert.equal(f.service.latest.revision,3);assert.equal(f.service.latest.credits,1300);f.service.dispose();
});
test('definite rejection clears pending; transport failure does not',async()=>{
  const f=fixture(async()=>({ok:true,json:async()=>({ok:false,error:{code:'conflict',message:'updated'}})}));await f.service.load();
  await assert.rejects(f.service.execute('deal',{},0),{code:'conflict'});assert.equal(f.service.pending,null);f.service.dispose();
  const g=fixture(async()=>{throw new TypeError('Failed to fetch');});await g.service.load();await assert.rejects(g.service.execute('deal',{},0));assert.ok(g.service.pending);g.service.dispose();
});
