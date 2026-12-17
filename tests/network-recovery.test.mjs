import test from 'node:test';import assert from 'node:assert/strict';
import {ScriptGameService} from '../dist/secure-service.js';import {initializeRecord} from '../server/game.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};};
function fixture({events=true,fetcher=async()=>({ok:true,json:async()=>({ok:true})}),profileStorage=memory(),...options}={}){
 const saved=initializeRecord(null,1).public,status={gameEnabled:true,apiUrl:'https://script.google.com/macros/s/test/exec'},callbacks=new Map(),reads=[];
 const api={ref:(_db,path)=>path,onValue:(path,callback)=>{callbacks.set(path,callback);if(events)queueMicrotask(()=>callback({val:()=>path==='serviceStatus'?status:saved}));return ()=>callbacks.delete(path);},
  get:async path=>{reads.push(path);return {val:()=>path==='serviceStatus'?status:saved};}};
 const user={uid:'alice',displayName:'Alice',photoURL:'',getIdToken:async()=>'synthetic'};
 const service=new ScriptGameService(api,{},user,{fetcher,storage:memory(),profileStorage,loadTimeout:40,fallbackDelay:5,probeDelay:5,timeout:40,...options});
 return {service,api,user,saved,status,callbacks,reads};
}
test('slow initial realtime subscription falls back to exactly two bounded reads',async()=>{
 const f=fixture({events:false});const s=await f.service.load();assert.equal(s.credits,500);assert.equal(f.service.readyForPlay,true);
 assert.deepEqual(f.reads.sort(),['accounts/alice/public','serviceStatus']);f.service.dispose();
});
test('healthy initial subscription does not add fallback reads',async()=>{
 const f=fixture();await f.service.load();await new Promise(resolve=>setTimeout(resolve,10));assert.deepEqual(f.reads,[]);f.service.dispose();
});
test('hung network produces bounded load error; late authoritative state can recover without resetting balance',async()=>{
 const f=fixture({events:false,loadTimeout:15});f.api.get=()=>new Promise(()=>{});
 await assert.rejects(f.service.load(),{code:'load-timeout'});assert.equal(f.service.readyForPlay,false);
 const states=[];f.service.subscribe(s=>states.push(s));
 f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,credits:1234,revision:7})});
 f.callbacks.get('serviceStatus')({val:()=>f.status});
 assert.equal(f.service.readyForPlay,true);assert.equal(states.at(-1).credits,1234);f.service.dispose();
});
test('one receipt read confirms a committed command while HTTP and live events are delayed',async()=>{
 let command,signal,writes=0;
 const f=fixture({timeout:200,fetcher:async(_url,options)=>{const c=JSON.parse(options.body).command;if(c.action==='init')return {ok:true,json:async()=>({ok:true})};command=c;signal=options.signal;writes++;return new Promise(()=>{});}});
 await f.service.load();f.api.get=async path=>{f.reads.push(path);return {val:()=>({...f.saved,credits:490,revision:1,receipts:{[command.requestId]:1}})};};
 const result=await f.service.execute('deal',{},0);assert.equal(result.credits,490);assert.equal(writes,1);assert.equal(f.reads.length,1);assert.equal(signal.aborted,true);assert.equal(f.service.pending,null);f.service.dispose();
});
test('receipt read without matching ack never guesses success; timeout aborts and retains original request',async()=>{
 let signal;
 const f=fixture({timeout:15,fetcher:async(_url,options)=>{signal=options.signal;return new Promise(()=>{});}});await f.service.load();
 await assert.rejects(f.service.execute('deal',{},0),{code:'timeout'});assert.ok(f.service.pending);assert.equal(f.service.latest.credits,500);assert.equal(signal.aborted,true);f.service.dispose();
});
test('late token resolution cannot dispatch a new write after the request timed out',async()=>{
 let release,writes=0;const f=fixture({timeout:10,fetcher:async()=>{writes++;return new Promise(()=>{});}});await f.service.load();await tick();const baseline=writes;
 f.user.getIdToken=()=>new Promise(resolve=>release=resolve);
 await assert.rejects(f.service.execute('deal',{},0),{code:'timeout'});release('synthetic');await tick();assert.equal(writes,baseline);assert.ok(f.service.pending);f.service.dispose();
});
test('successful unchanged profile sync is reused for six hours; failed sync is not cached',async()=>{
 const profileStorage=memory();let calls=0;
 const fetcher=async()=>{calls++;return {ok:true,json:async()=>({ok:true})};};
 const a=fixture({profileStorage,fetcher});await a.service.load();await tick();assert.equal(calls,1);a.service.dispose();
 const b=fixture({profileStorage,fetcher});await b.service.load();await tick();assert.equal(calls,1);
 b.user.displayName='New name';await b.service.syncRankingProfile();assert.equal(calls,2);b.service.dispose();
 const empty=memory(),c=fixture({profileStorage:empty,fetcher:async()=>({ok:false})});await c.service.load();await tick();assert.equal(empty.getItem('5pk-profile-sync:alice'),undefined);c.service.dispose();
});
