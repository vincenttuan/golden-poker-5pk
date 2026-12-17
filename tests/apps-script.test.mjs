import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';
const source=readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
function runtime({cache=false}={}){
 const records=new Map(),calls=[],properties=new Map([['DRAW_SECRET','test-secret'],['GAME_ENABLED','true']]);
 const cacheValues=new Map(),metrics={hmac:0,uuid:0},faults={};
 const c=vm.createContext({console,Date,Intl,Uint32Array,JSON,Map,Set,ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k),setProperty:(k,v)=>properties.set(k,v)})},
 ScriptApp:{getOAuthToken:()=>'owner-test-token'},
 CacheService:cache?{getScriptCache:()=>({get:key=>{if(faults.cache)throw Error('cache unavailable');return cacheValues.get(key)||null;},put:(key,value,ttl)=>{if(faults.cache)throw Error('cache unavailable');assert.equal(ttl,60);cacheValues.set(key,value);},remove:key=>cacheValues.delete(key)})}:undefined,
 Utilities:{getUuid:()=>{metrics.uuid++;return randomUUID();},computeHmacSha256Signature:(s,key)=>{metrics.hmac++;return Array.from(createHmac('sha256',key).update(s).digest());},base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString()})},
 UrlFetchApp:{fetch:(url,o)=>{
  calls.push({url,options:o});let code=200,value,etag;
  if(url.includes('accounts:lookup')){value={users:[{localId:'alice',displayName:'Alice',photoUrl:'https://lh3.googleusercontent.com/a/test',emailVerified:true,providerUserInfo:[{providerId:'google.com'}]}]};}
  else{const parsed=new URL(url),key=parsed.pathname,old=records.get(key);etag=String(old?.revision||0);
   if(o.method==='put'){if(o.headers['if-match']!==etag){code=412;value=old?.value||null;}else{value=JSON.parse(o.payload);records.set(key,{value,revision:Number(etag)+1});etag=String(Number(etag)+1);if(faults.afterWrite===key){faults.afterWrite=null;throw Error('response lost');}}}
   else if(parsed.searchParams.get('shallow')==='true'){assert.equal(o.headers['X-Firebase-ETag'],undefined,'shallow reads cannot request ETags');const prefix=key.replace(/\.json$/,'/');value=Object.fromEntries([...records.keys()].filter(k=>k.startsWith(prefix)).map(k=>[k.slice(prefix.length).replace(/\.json$/,''),true]));}
   else value=old?.value||null;
  }
  return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(value),getAllHeaders:()=>({ETag:etag})};
 }}});vm.runInContext(source,c);return {c,calls,records,properties,cacheValues,metrics,faults};
}
const token=(extra={})=>'e30.'+Buffer.from(JSON.stringify({aud:'golden-5pk-vincenttuan',iss:'https://securetoken.google.com/golden-5pk-vincenttuan',sub:'alice',exp:Date.now()/1000+3600,firebase:{sign_in_provider:'google.com'},...extra})).toString('base64url')+'.test';
const command=action=>({action,revision:0,payload:{},requestId:'r-'+randomUUID()});
function post(r,c,idToken=token()){r.c.event={postData:{contents:JSON.stringify({idToken,command:c})}};return vm.runInContext('doPost(event)',r.c);}
test('Apps Script authenticates, stores private deck and exposes safe projection',()=>{
 const r=runtime();assert.equal(post(r,command('init')).state.credits,500);
 const c=command('deal'),a=post(r,c),b=post(r,c);assert.equal(a.ok,true);assert.equal(a.state.credits,490);assert.equal(b.state.credits,490);assert.equal(a.state.deck,undefined);
 assert.equal(r.records.get('/accounts/alice.json').value.game.deck.length,47);
 assert.deepEqual(r.records.get('/leaderboard/alice.json').value,{name:'Alice',photoURL:'https://lh3.googleusercontent.com/a/test',credits:490,revision:1});
 assert.ok(r.calls.filter(c=>c.url.includes('accounts/alice')).every(c=>c.options.headers.Authorization==='Bearer owner-test-token'));
 assert.ok(!JSON.stringify(a).includes('owner-test-token'));assert.ok(!source.includes('LockService'));
});
test('wrong audience, provider, UID or expired token rejected before database',()=>{
 for(const extra of [{aud:'other'},{iss:'other'},{sub:'bob'},{exp:1},{firebase:{sign_in_provider:'password'}}]){
  const r=runtime(),result=post(r,command('init'),token(extra));assert.equal(result.error.code,'unauthenticated');assert.equal(r.records.size,0);
 }
});
test('deployed bundle grants 500 once and daily 150 once, including leaderboard',()=>{
 const r=runtime();assert.equal(post(r,command('init')).state.credits,500);
 const daily=command('daily');assert.equal(post(r,daily).state.credits,650);
 assert.equal(post(r,daily).state.credits,650);
 assert.equal(post(r,command('init')).state.credits,650);
 assert.equal(r.records.get('/leaderboard/alice.json').value.credits,650);
});
test('malformed command rejected before URL fetch; maintenance fails closed',()=>{
 const r=runtime();assert.equal(post(r,{...command('deal'),payload:{credits:99999}}).error.code,'invalid-argument');assert.equal(r.calls.length,0);
 r.properties.set('GAME_ENABLED','false');assert.equal(post(r,command('init')).error.code,'maintenance');assert.equal(r.calls.length,0);
});
test('Apps Script publishes audit after canonical commit; repeats repair projections without duplicate transaction',()=>{
 const r=runtime();post(r,command('init'));const daily=command('daily');post(r,daily);
 const account=r.records.get('/accounts/alice.json').value;
 assert.equal(account.monitor.audit.events.slot1.deltaCredits,150);
 assert.equal(r.records.get('/monitorPlayers/alice.json').value.credits,650);
 r.records.delete('/auditEvents/alice.json');r.records.delete('/monitorPlayers/alice.json');
 post(r,daily);assert.equal(r.records.get('/auditEvents/alice.json').value.headRevision,1);
 assert.equal(Object.keys(r.records.get('/auditEvents/alice.json').value.events).length,2);
 assert.ok(!JSON.stringify(r.records.get('/monitorPlayers/alice.json').value).includes('test-secret'));
});
test('backfill preserves game/public/revision and status fields, initializes only baseline, and is repeatable',()=>{
 const r=runtime();post(r,command('init'));post(r,command('deal'));
 const account=r.records.get('/accounts/alice.json');delete account.value.monitor;
 const before=JSON.stringify(account.value);r.records.set('/serviceStatus.json',{value:{gameEnabled:false,apiUrl:'existing',custom:'retain'},revision:1});
 vm.runInContext('initializeMonitorSnapshots()',r.c);
 const after=r.records.get('/accounts/alice.json').value;assert.equal(JSON.stringify({...after,monitor:undefined}),before);
 assert.equal(after.monitor.sources.baseline,490);assert.deepEqual(after.monitor.audit.events,{});
 const status=r.records.get('/serviceStatus.json').value;assert.equal(status.gameEnabled,false);assert.equal(status.apiUrl,'existing');assert.equal(status.custom,'retain');assert.equal(status.monitorEnabled,true);
 assert.deepEqual(status.monitorCapabilities,{grants:false,moderation:false,transfers:false});
 const since=after.monitor.auditSince;vm.runInContext('initializeMonitorSnapshots()',r.c);assert.equal(r.records.get('/accounts/alice.json').value.monitor.auditSince,since);
});

test('warm projection ETags reduce each hand action from nine external requests to six without caching account authority',()=>{
 const counts=[];
 for(const cache of [false,true]){
  const r=runtime({cache});post(r,command('init'));vm.runInContext('serverDeck=()=>Array.from({length:52},(_,i)=>i)',r.c);
  const stages=[];
  for(const action of ['deal','draw','collect']){
   const account=r.records.get('/accounts/alice.json').value;account.lastActionAt=0;
   const c={...command(action),revision:account.revision,payload:action==='draw'?{held:Array(5).fill(true)}:{}};
   const start=r.calls.length,result=post(r,c);assert.equal(result.ok,true,JSON.stringify(result));stages.push(r.calls.length-start);
  }
  counts.push(stages);assert.equal(r.records.get('/accounts/alice.json').value.game.credits,1490);
  assert.equal(r.records.get('/monitorPlayers/alice.json').value.sources.unexplained,0);
  for(const [key,value] of r.cacheValues){assert.match(key,/^projection-v1:\/(leaderboard|auditEvents|monitorPlayers)\/alice$/);assert.doesNotMatch(value,/test-secret|owner-test-token|"deck"|"hand"|"game"/);}
 }
 assert.deepEqual(counts,[[9,9,9],[6,6,6]]);
});

test('stale cached ETag cannot overwrite a newer projection written by another service',()=>{
 const r=runtime({cache:true});post(r,command('init'));
 r.records.set('/leaderboard/alice.json',{revision:20,value:{name:'Alice',photoURL:'',credits:999,revision:20}});
 const before=r.calls.length;assert.equal(post(r,command('daily')).ok,true);
 assert.equal(r.records.get('/leaderboard/alice.json').value.credits,999);
 const rankingCalls=r.calls.slice(before).filter(c=>c.url.includes('/leaderboard/alice.json'));
 assert.deepEqual(rankingCalls.map(c=>c.options.method),['put','get']);
 assert.equal(r.records.get('/accounts/alice.json').value.game.credits,650);
});

test('cold, evicted, invalid and unavailable cache use authoritative ETags and still publish',()=>{
 for(const mode of ['evicted','invalid','unavailable']){
  const r=runtime({cache:true});post(r,command('init'));
  if(mode==='evicted')r.cacheValues.clear();
  if(mode==='invalid')for(const key of r.cacheValues.keys())r.cacheValues.set(key,'invalid json');
  if(mode==='unavailable')r.faults.cache=true;
  const start=r.calls.length;assert.equal(post(r,command('daily')).ok,true);assert.equal(r.calls.length-start,9);
  assert.equal(r.records.get('/monitorPlayers/alice.json').value.credits,650);
 }
});

test('lost projection write response invalidates cached ETag and duplicate command repairs without another credit',()=>{
 const r=runtime({cache:true});post(r,command('init'));r.faults.afterWrite='/leaderboard/alice.json';
 const c=command('daily');assert.equal(post(r,c).ok,true);assert.equal(post(r,c).state.credits,650);
 assert.equal(r.records.get('/leaderboard/alice.json').value.credits,650);
 assert.equal(r.records.get('/monitorPlayers/alice.json').value.credits,650);
});

test('cached duplicate command still verifies identity and reads authoritative account',()=>{
 const r=runtime({cache:true});post(r,command('init'));const c=command('daily');post(r,c);
 const start=r.calls.length;assert.equal(post(r,c).state.credits,650);
 assert.equal(r.calls.length-start,2);assert.match(r.calls[start].url,/accounts:lookup/);assert.match(r.calls[start+1].url,/accounts\/alice.json/);
});

test('shuffle consumes all HMAC words, uses fresh per-operation seeds and keeps 52 unique cards',()=>{
 const r=runtime(),first=vm.runInContext('serverDeck()',r.c);
 assert.equal(new Set(first).size,52);assert.equal(Math.min(...first),0);assert.equal(Math.max(...first),51);
 assert.equal(r.metrics.uuid,2);assert.ok(r.metrics.hmac<=8);
 const second=vm.runInContext('serverDeck()',r.c);assert.notDeepEqual(Array.from(first),Array.from(second));assert.equal(r.metrics.uuid,4);
});

test('HMAC stream rejection sampling discards out-of-range words rather than applying biased modulo',()=>{
 const r=runtime();let digests=0;r.c.Utilities.computeHmacSha256Signature=()=>{digests++;return Array(32).fill(digests===1?-1:0);};
 assert.equal(vm.runInContext('serverRandom(10)',r.c),0);assert.equal(digests,2);
 assert.throws(()=>vm.runInContext('serverRandom(0)',r.c),/Invalid random range/);
});
