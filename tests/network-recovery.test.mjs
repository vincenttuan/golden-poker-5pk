import test from 'node:test';import assert from 'node:assert/strict';
import {ScriptGameService} from '../dist/secure-service.js';import {initializeRecord} from '../server/game.js';
import {createQuotaGuard} from '../dist/arcade-quota.js';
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
 const result=await f.service.execute('deal',{},0);assert.equal(result.credits,490);assert.equal(writes,1);assert.equal(f.reads.length,1);assert.equal(signal.aborted,false);assert.equal(f.service.pending,null);f.service.dispose();assert.equal(signal.aborted,true);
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
test('first visit and unchanged profile load issue no POST; changed profile syncs once',async()=>{
 const profileStorage=memory();let calls=0;
 const fetcher=async()=>{calls++;return {ok:true,json:async()=>({ok:true})};};
 const a=fixture({profileStorage,fetcher});await a.service.load();await tick();assert.equal(calls,0);a.service.dispose();
 const b=fixture({profileStorage,fetcher});await b.service.load();await tick();assert.equal(calls,0);
 b.user.displayName='New name';await b.service.syncRankingProfile();assert.equal(calls,1);await b.service.syncRankingProfile();assert.equal(calls,1);b.service.dispose();
});
test('failed changed-profile repair is throttled across reloads and never becomes a pending game command',async()=>{
 const profileStorage=memory();let calls=0;const fetcher=async()=>{calls++;throw Error('offline');};
 const a=fixture({profileStorage,fetcher});await a.service.load();a.user.displayName='Changed';await a.service.syncRankingProfile();await a.service.syncRankingProfile();assert.equal(calls,1);assert.equal(a.service.pending,null);a.service.dispose();
 const b=fixture({profileStorage,fetcher});b.user.displayName='Changed';await b.service.load();await tick();assert.equal(calls,1);b.service.dispose();
});

const quota={code:'resource-exhausted',reason:'google-urlfetch-daily',scope:'owner',retryAfterMs:300000,message:'daily limit'};
const usageWarning={schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:100,nextExpiryAt:86400100,warningClearsAt:86400100};
test('receipt resolves play immediately; existing late HTTP delivers usage only without changing a later command',async()=>{
 const requests=[],notices=[];const f=fixture({timeout:500,probeDelay:1000,onUsage:u=>notices.push(u),fetcher:(_url,o)=>new Promise(resolve=>requests.push({resolve,signal:o.signal,command:JSON.parse(o.body).command}))});await f.service.load();
 const first=f.service.execute('deal',{},0);await tick();const id=requests[0].command.requestId;
 f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,revision:1,credits:490,receipts:{[id]:1}})});
 assert.equal((await first).credits,490);assert.equal(requests[0].signal.aborted,false);assert.equal(f.service.inflight,false);
 const second=f.service.execute('draw',{},1);await tick();const secondId=f.service.pending.requestId;
 requests[0].resolve({ok:true,json:async()=>({ok:true,usage:usageWarning,state:{...f.saved,revision:99,credits:99999}})});await tick();
 assert.deepEqual(notices,[usageWarning]);assert.equal(f.service.latest.credits,490);assert.equal(f.service.latest.revision,1);assert.equal(f.service.pending.requestId,secondId);
 requests[1].resolve({ok:true,json:async()=>({ok:true,state:{...f.saved,revision:2,credits:490,receipts:{[secondId]:2}}})});await second;
 assert.equal(requests.length,2);assert.equal(f.service.pending,null);f.service.dispose();
});
test('original deadline bounds late HTTP and never resends or emits a timed-out usage notice',async()=>{
 let resolve,signal,calls=0;const notices=[];
 const f=fixture({timeout:20,probeDelay:1000,onUsage:u=>notices.push(u),fetcher:(_url,o)=>{calls++;signal=o.signal;return new Promise(r=>resolve=r);}});await f.service.load();
 const action=f.service.execute('deal',{},0);await tick();const id=f.service.pending.requestId;
 f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,revision:1,receipts:{[id]:1}})});await action;
 await new Promise(r=>setTimeout(r,35));assert.equal(signal.aborted,true);assert.equal(calls,1);assert.equal(f.service.controllers.size,0);
 resolve({ok:true,json:async()=>({ok:true,usage:usageWarning,state:f.saved})});await tick();assert.deepEqual(notices,[]);assert.equal(calls,1);f.service.dispose();
});
test('account disposal suppresses an old request notice and late HTTP failure cannot undo an acknowledged result',async()=>{
 for(const dispose of [false,true]){
  let resolve,signal;const notices=[];const f=fixture({timeout:100,onUsage:u=>notices.push(u),fetcher:(_url,o)=>{signal=o.signal;return new Promise(r=>resolve=r);}});await f.service.load();
  const action=f.service.execute('deal',{},0);await tick();const id=f.service.pending.requestId;
  f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,revision:1,credits:490,receipts:{[id]:1}})});await action;
  if(dispose)f.service.dispose();
  resolve({ok:true,json:async()=>({ok:false,error:{code:'unavailable',message:'old response'},usage:usageWarning})});await tick();
  assert.equal(f.service.latest.credits,490);assert.equal(f.service.pending,null);assert.equal(signal.aborted,true);assert.equal(notices.length,dispose?0:1);f.service.dispose();
 }
});
test('receipt obtained before token resolution prevents an unnecessary late POST',async()=>{
 let release,calls=0;const f=fixture({timeout:100,fetcher:async()=>{calls++;throw Error('must not POST');}});await f.service.load();f.user.getIdToken=()=>new Promise(resolve=>release=resolve);
 const action=f.service.execute('deal',{},0),id=f.service.pending.requestId;
 f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,revision:1,receipts:{[id]:1}})});await action;release('synthetic');await tick();assert.equal(calls,0);assert.equal(f.service.controllers.size,0);f.service.dispose();
});
test('usage is advisory on success and error; a broken notice callback never changes either result',async()=>{
 for(const success of [false,true]){
  const f=fixture({onUsage:()=>{throw Error('UI unavailable');},fetcher:async(_url,o)=>{const c=JSON.parse(o.body).command;return {ok:true,json:async()=>success?{ok:true,usage:usageWarning,state:{...f.saved,revision:1,receipts:{[c.requestId]:1}}}:{ok:false,usage:{schemaVersion:1,status:'unavailable'},error:{code:'unavailable',message:'original'}}};}});await f.service.load();
  if(success){assert.equal((await f.service.execute('deal',{},0)).revision,1);assert.equal(f.service.pending,null);}else{await assert.rejects(f.service.execute('deal',{},0),{code:'unavailable',message:'original'});assert.ok(f.service.pending);}
  f.service.dispose();
 }
});
test('daily exhaustion retains original command; shared guard blocks other games and expiry never auto-retries',async()=>{
 const shared=memory();let now=1000,calls=0;const bodies=[];
 const f=fixture({quotaGuard:createQuotaGuard({storage:shared,now:()=>now}),fetcher:async(_url,options)=>{
  calls++;const c=JSON.parse(options.body).command;bodies.push(c);
  return {ok:true,json:async()=>calls===1?{ok:false,error:quota}:{ok:true,state:{...f.saved,revision:1,credits:490,receipts:{[c.requestId]:1}}}};
 }});await f.service.load();
 await assert.rejects(f.service.execute('deal',{},0),{...quota,name:'Error'});const original={...f.service.pending};
 const other=createQuotaGuard({storage:shared,now:()=>now});assert.throws(()=>other.assertAllowed(),{code:'resource-exhausted'});
 await assert.rejects(f.service.execute('daily',{},99),{code:'resource-exhausted'});assert.deepEqual(f.service.pending,original);assert.equal(calls,1);
 now+=300001;await tick();assert.equal(calls,1);assert.equal(other.remainingMs(),0);
 assert.equal((await f.service.execute('retry',{},99)).credits,490);assert.deepEqual(bodies,[original,original]);assert.equal(f.service.pending,null);f.service.dispose();
});
test('successful state plus quota remains success and prevents next POST without creating a new pending command',async()=>{
 let calls=0;const guard=createQuotaGuard({storage:memory()});
 const f=fixture({quotaGuard:guard,fetcher:async(_url,options)=>{calls++;const c=JSON.parse(options.body).command;return {ok:true,json:async()=>({ok:true,quota,state:{...f.saved,revision:1,credits:490,receipts:{[c.requestId]:1}}})};}});
 await f.service.load();assert.equal((await f.service.execute('deal',{},0)).credits,490);assert.equal(f.service.pending,null);
 await assert.rejects(f.service.execute('draw',{},1),{code:'resource-exhausted'});assert.equal(calls,1);assert.equal(f.service.pending,null);f.service.dispose();
});
test('quota learned while token is pending stops POST, but authoritative receipts still settle during cooldown',async()=>{
 let release,calls=0;const guard=createQuotaGuard({storage:memory()});
 const f=fixture({quotaGuard:guard,fetcher:async()=>{calls++;throw Error('should not POST');}});await f.service.load();
 f.user.getIdToken=()=>new Promise(resolve=>release=resolve);const action=f.service.execute('deal',{},0);const id=f.service.pending.requestId;
 guard.observe(quota);release('synthetic');await assert.rejects(action,{code:'resource-exhausted'});assert.equal(calls,0);assert.equal(f.service.pending.requestId,id);
 f.callbacks.get('accounts/alice/public')({val:()=>({...f.saved,revision:1,credits:490,receipts:{[id]:1}})});
 assert.equal(f.service.latest.credits,490);assert.equal(f.service.pending,null);f.service.dispose();
});
test('already-known receipt can settle an original pending command without POST during quota cooldown',async()=>{
 const guard=createQuotaGuard({storage:memory()});let calls=0;
 const f=fixture({quotaGuard:guard,fetcher:async()=>{calls++;throw Error('should not POST');}});await f.service.load();
 f.service.latest={...f.saved,revision:1,receipts:{known:1}};f.service.pending={action:'daily',requestId:'known'};guard.observe(quota);
 assert.equal((await f.service.execute('retry',{},0)).revision,1);assert.equal(calls,0);assert.equal(f.service.pending,null);f.service.dispose();
});
