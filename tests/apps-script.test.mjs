import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';
const source=readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
function firebaseValue(value){
 if(value==null)return null;if(typeof value!=='object')return value;
 if(Array.isArray(value)){const out=value.map(firebaseValue);return out.some(v=>v!==null)?out:null;}
 const entries=Object.keys(value).sort().map(k=>[k,firebaseValue(value[k])]).filter(([,v])=>v!==null);
 return entries.length?Object.fromEntries(entries):null;
}
function runtime({cache=false,firebase=false,usage=false,googleSubject}={}){
 const records=new Map(),calls=[],properties=new Map([['DRAW_SECRET','test-secret'],['GAME_ENABLED','true']]);
 const cacheValues=new Map(),usageReports=[],diagnosticReports=[],metrics={hmac:0,uuid:0,propertyReads:0,propertyWrites:0,cacheReads:0,cacheWrites:0,cacheRemoves:0},faults={};
 const c=vm.createContext({console,Date,Intl,Uint32Array,JSON,Map,Set,ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>{metrics.propertyReads++;return properties.get(k);},setProperty:(k,v)=>{metrics.propertyWrites++;if(faults.propertyWrite)throw Error('properties unavailable');properties.set(k,v);}})},
 ScriptApp:{getOAuthToken:()=>'owner-test-token'},
 ArcadeUsage:usage?{recordDiagnosticUsage:input=>{diagnosticReports.push(JSON.parse(JSON.stringify(input)));return {schemaVersion:1,status:'ok',count:input.events[0].count};},recordUsage:input=>{usageReports.push(JSON.parse(JSON.stringify(input)));if(faults.usage)throw Error('private library unavailable');return faults.usageValue||{schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:Date.now(),nextExpiryAt:Date.now()+86400000,warningClearsAt:Date.now()+86400000};}}:undefined,
 CacheService:cache?{getScriptCache:()=>({get:key=>{metrics.cacheReads++;if(faults.cache)throw Error('cache unavailable');return cacheValues.get(key)||null;},put:(key,value,ttl)=>{metrics.cacheWrites++;if(faults.cache)throw Error('cache unavailable');assert.equal(ttl,60);cacheValues.set(key,value);},remove:key=>{metrics.cacheRemoves++;return cacheValues.delete(key);}})}:undefined,
 Utilities:{getUuid:()=>{metrics.uuid++;return randomUUID();},computeHmacSha256Signature:(s,key)=>{metrics.hmac++;return Array.from(createHmac('sha256',key).update(s).digest());},base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString()})},
 UrlFetchApp:{fetch:(url,o)=>{
  calls.push({url,options:o});let code=200,value,etag;
  if(faults.fetchAt===calls.length)throw Error(faults.fetchMessage);
  if(url.includes('accounts:lookup')){value={users:[{localId:'alice',displayName:'Alice',photoUrl:'https://lh3.googleusercontent.com/a/test',emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:googleSubject}]}]};}
  else{const parsed=new URL(url),key=parsed.pathname,old=records.get(key);etag=String(old?.revision||0);
   if(o.method==='put'){if(faults.conflictPath===key&&faults.conflicts>0){faults.conflicts--;code=412;value=old?.value||null;}else if(o.headers['if-match']!==etag){code=412;value=old?.value||null;}else{value=JSON.parse(o.payload);if(firebase)value=firebaseValue(value);records.set(key,{value,revision:Number(etag)+1});etag=String(Number(etag)+1);if(faults.afterWrite===key){faults.afterWrite=null;throw Error('response lost');}}}
   else if(parsed.searchParams.get('shallow')==='true'){assert.equal(o.headers['X-Firebase-ETag'],undefined,'shallow reads cannot request ETags');const prefix=key.replace(/\.json$/,'/');value=Object.fromEntries([...records.keys()].filter(k=>k.startsWith(prefix)).map(k=>[k.slice(prefix.length).replace(/\.json$/,''),true]));}
   else value=old?.value||null;
  }
  if(url.includes('accounts:lookup')&&faults.authCode)code=faults.authCode;
  return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(value),getAllHeaders:()=>({ETag:etag})};
 }}});vm.runInContext(source,c);return {c,calls,records,properties,cacheValues,metrics,faults,usageReports,diagnosticReports};
}
const token=(extra={})=>'e30.'+Buffer.from(JSON.stringify({aud:'golden-5pk-vincenttuan',iss:'https://securetoken.google.com/golden-5pk-vincenttuan',sub:'alice',exp:Date.now()/1000+3600,firebase:{sign_in_provider:'google.com'},...extra})).toString('base64url')+'.test';
const command=action=>({action,revision:0,payload:{},requestId:'r-'+randomUUID()});
function post(r,c,idToken=token()){r.c.event={postData:{contents:JSON.stringify({idToken,command:c})}};return vm.runInContext('doPost(event)',r.c);}

const dailyError='Service invoked too many times for one day: urlfetch.';
test('usage counts actual auth, account and projection attempts once without additional fetches or public subject',()=>{
 const r=runtime({cache:true,firebase:true,usage:true,googleSubject:'synthetic-google-subject'});const start=Date.now();
 const init=post(r,command('init'));assert.equal(init.ok,true);assert.equal(init.usage.warning,true);assert.equal(r.calls.length,10);
 assert.equal(r.usageReports.length,1);assert.equal(r.usageReports[0].gameId,'golden-poker-5pk');assert.equal(r.usageReports[0].googleSubject,'synthetic-google-subject');
 assert.equal(r.usageReports[0].events.reduce((n,e)=>n+e.count,0),10);assert.ok(r.usageReports[0].events.every(e=>e.at>=start&&e.at<=Date.now()&&Number.isInteger(e.count)));
 const c=command('daily');assert.equal(post(r,c).ok,true);assert.equal(post(r,c).ok,true);
 assert.deepEqual(r.usageReports.map(p=>p.events.reduce((n,e)=>n+e.count,0)),[10,6,2]);assert.equal(r.calls.length,18);
 assert.doesNotMatch(JSON.stringify(init),/synthetic-google-subject|googleSubject|owner-test-token/);
 assert.doesNotMatch(JSON.stringify([...r.records.values()]),/synthetic-google-subject|googleSubject/);
});
test('library failure or malformed output preserves successful score and original failed operation',()=>{
 for(const failure of ['throw','malformed']){
  const r=runtime({usage:true,googleSubject:'synthetic-google-subject'});r.faults.usage=failure==='throw';if(failure==='malformed')r.faults.usageValue={status:'ok',count:-1,googleSubject:'must-not-leak'};
  const init=post(r,command('init'));assert.equal(init.ok,true);assert.equal(init.state.credits,500);assert.deepEqual(init.usage,{schemaVersion:1,status:'unavailable'});
  const rejected=post(r,command('collect'));assert.equal(rejected.ok,false);assert.equal(rejected.error.code,'failed-precondition');assert.deepEqual(rejected.usage,{schemaVersion:1,status:'unavailable'});assert.equal(r.usageReports.length,2);
 }
 const absent=runtime({googleSubject:'synthetic-google-subject'});assert.equal(post(absent,command('init')).ok,true);assert.equal(absent.usageReports.length,0);
});
test('server-only aggregate report signal never leaks into player responses or overrides their personal notice',()=>{
 for(const aggregateRecorded of [true,false]){
  const r=runtime({usage:true,googleSubject:'synthetic-google-subject'});
  r.faults.usageValue={schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:Date.now(),nextExpiryAt:null,warningClearsAt:null,aggregateRecorded,recordedTotal:12345};
  const result=post(r,command('init'));assert.equal(result.ok,true);assert.equal(result.usage.warning,true);assert.equal(result.state.credits,500);
  assert.doesNotMatch(JSON.stringify(result),/aggregateRecorded|recordedTotal/);assert.equal(r.usageReports.length,1);assert.equal(r.calls.length,10);
 }
});
test('unverified or missing identity reports anonymous attempts without exposing a player warning',()=>{
 const missing=runtime({usage:true});assert.equal(post(missing,command('init')).usage.status,'unavailable');assert.equal(missing.usageReports.length,1);
 const rejected=runtime({usage:true,googleSubject:'synthetic-google-subject'});rejected.faults.authCode=400;assert.equal(post(rejected,command('init')).error.code,'unauthenticated');assert.equal(rejected.calls.length,1);assert.equal(rejected.usageReports.length,1);
 const mismatch=runtime({usage:true,googleSubject:'synthetic-google-subject'});assert.equal(post(mismatch,command('init'),token({sub:'bob'})).error.code,'unauthenticated');assert.equal(mismatch.usageReports.length,1);
 for(const r of [missing,rejected,mismatch]){assert.equal(r.usageReports[0].googleSubject,null);assert.equal(r.usageReports[0].quotaExhausted,false);assert.equal(r.usageReports[0].events.reduce((n,e)=>n+e.count,0),r.calls.length);}
});
test('anonymous failures report daily exhaustion only on the observed fetch, never on cooldown',()=>{
 for(const message of [dailyError,'Service invoked too many times: urlfetch.','單日叫用下列服務的次數過多：urlfetch。']){
  const r=runtime({usage:true});r.faults.fetchAt=1;r.faults.fetchMessage=message;
  const result=post(r,command('init'));assert.equal(result.error.reason,'google-urlfetch-daily');assert.equal(result.usage.status,'unavailable');
  assert.equal(r.usageReports.length,1);assert.equal(r.usageReports[0].quotaExhausted,true);assert.equal(r.usageReports[0].googleSubject,null);assert.equal(r.calls.length,1);
  assert.equal(post(r,command('init')).error.reason,'google-urlfetch-daily');assert.equal(r.usageReports.length,1);assert.equal(r.calls.length,1);
 }
});
test('anonymous network, short throttle, HTTP errors and library failures preserve original errors',()=>{
 for(const message of ['Failed to fetch','Service invoked too many times in a short time: urlfetch.','短時間內叫用下列服務的次數過多：urlfetch。']){
  const r=runtime({usage:true});r.faults.fetchAt=1;r.faults.fetchMessage=message;r.faults.usage=true;
  const result=post(r,command('init'));assert.equal(result.error.code,'unavailable');assert.equal(result.error.reason,undefined);assert.equal(r.usageReports.length,1);assert.equal(r.usageReports[0].quotaExhausted,false);assert.equal(r.calls.length,1);
 }
 for(const code of [400,429,503]){const r=runtime({usage:true});r.faults.authCode=code;post(r,command('init'));assert.equal(r.usageReports.length,1);assert.equal(r.usageReports[0].quotaExhausted,false);assert.equal(r.usageReports[0].googleSubject,null);}
});
test('zero-attempt invalid input never reports or accepts client quota signals',()=>{
 const r=runtime({usage:true});assert.equal(post(r,command('init'),'bad').error.code,'unauthenticated');
 r.c.event={postData:{contents:'{'}};assert.equal(vm.runInContext('doPost(event)',r.c).error.code,'invalid-argument');
 r.c.event={postData:{contents:JSON.stringify({idToken:token(),command:command('init'),quotaExhausted:true})}};assert.equal(vm.runInContext('doPost(event)',r.c).error.code,'invalid-argument');
 assert.equal(r.calls.length,0);assert.equal(r.usageReports.length,0);
});
test('editor usage diagnostic needs coordinated synthetic input and uses only the diagnostic library namespace',()=>{
 const r=runtime({usage:true});assert.throws(()=>vm.runInContext('verifyUsageLibraryRuntime()',r.c),/required/);assert.equal(r.diagnosticReports.length,0);
 assert.equal(vm.runInContext('verifyUsageShared300().verified',r.c),true);
 assert.equal(r.diagnosticReports.length,1);assert.equal(r.diagnosticReports[0].runId,'usage-integration-20261218-1750-v1');assert.equal(r.diagnosticReports[0].events[0].count,300);
 assert.equal(r.usageReports.length,0);assert.equal(r.calls.length,0);assert.equal(r.records.size,0);
});
test('quota monitor diagnostic uses only isolated library recording, never URL fetch or live aggregates',()=>{
 const r=runtime({usage:true}),reports=[];
 r.c.ArcadeUsage.recordDiagnosticQuota=input=>{reports.push(input);return {schemaVersion:1,status:'partial',recordedTotal:900,games:[{gameId:'golden-poker-5pk',status:'ok',recorded:300}]};};
 assert.throws(()=>vm.runInContext('verifyQuotaMonitorRuntime()',r.c),/required/);assert.equal(reports.length,0);
 assert.equal(vm.runInContext('verifyQuotaMonitorShared300().verified',r.c),true);
 assert.equal(reports.length,1);assert.equal(reports[0].runId,'quota-monitor-20261218-1822-v3');assert.equal(reports[0].events[0].count,300);assert.equal(reports[0].gameId,'golden-poker-5pk');
 assert.equal(r.calls.length,0);assert.equal(r.records.size,0);assert.equal(r.usageReports.length,0);assert.equal(r.metrics.propertyReads,0);
 for(const bad of [{schemaVersion:1,status:'unavailable'},{schemaVersion:1,status:'ok',recordedTotal:1200,games:[{gameId:'golden-poker-5pk',status:'ok',recorded:600}]}]){
  r.c.ArcadeUsage.recordDiagnosticQuota=()=>bad;assert.throws(()=>vm.runInContext("verifyQuotaMonitorRuntime('synthetic-invalid-summary',300)",r.c),/do not retry/);
 }
});
test('failed fetch, CAS conflict and projection quota remain counted; blocked cooldown and editor checks do not report',()=>{
 const r=runtime({cache:true,usage:true,googleSubject:'synthetic-google-subject'});post(r,command('init'));
 r.faults.conflictPath='/accounts/alice.json';r.faults.conflicts=3;assert.equal(post(r,command('daily')).error.code,'conflict');assert.equal(r.usageReports.at(-1).events.reduce((n,e)=>n+e.count,0),7);assert.equal(r.usageReports.at(-1).quotaExhausted,false);
 r.faults.fetchAt=r.calls.length+4;r.faults.fetchMessage=dailyError;
 const committed=post(r,command('daily'));assert.equal(committed.ok,true);assert.equal(committed.usage.status,'ok');assert.equal(committed.quota.reason,'google-urlfetch-daily');assert.equal(r.usageReports.at(-1).events.reduce((n,e)=>n+e.count,0),4);assert.equal(r.usageReports.at(-1).quotaExhausted,true);
 const reports=r.usageReports.length,calls=r.calls.length;assert.equal(post(r,command('init')).error.reason,'google-urlfetch-daily');assert.equal(r.usageReports.length,reports);assert.equal(r.calls.length,calls);
 vm.runInContext('doGet();verifyQuotaPureRuntime()',r.c);assert.equal(r.usageReports.length,reports);
});
test('both daily URL Fetch spellings open a bounded circuit; further requests cost zero fetches',()=>{
 for(const message of [dailyError,'Service invoked too many times: urlfetch.','單日叫用下列服務的次數過多：urlfetch。']){
  const r=runtime();r.faults.fetchAt=1;r.faults.fetchMessage=message;
  const a=post(r,command('init'));assert.equal(a.error.code,'resource-exhausted');assert.equal(a.error.scope,'owner');assert.equal(a.error.reason,'google-urlfetch-daily');
  assert.ok(a.error.retryAfterMs>0&&a.error.retryAfterMs<=300000);assert.equal(r.calls.length,1);assert.equal(r.metrics.propertyReads,2);assert.equal(r.metrics.propertyWrites,1);
  const until=r.properties.get('URLFETCH_DAILY_BLOCKED_UNTIL');const b=post(r,command('init'));
  assert.equal(b.error.reason,'google-urlfetch-daily');assert.equal(r.calls.length,1);assert.equal(r.metrics.propertyReads,4);assert.equal(r.metrics.propertyWrites,1);assert.equal(r.properties.get('URLFETCH_DAILY_BLOCKED_UNTIL'),until);
  r.properties.set('URLFETCH_DAILY_BLOCKED_UNTIL',String(Date.now()-1));r.faults.fetchAt=2;
  assert.equal(post(r,command('init')).error.reason,'google-urlfetch-daily');assert.equal(r.calls.length,2);assert.equal(r.metrics.propertyWrites,2);
 }
});
test('short-time throttle, another service quota and network error never signal shared daily exhaustion',()=>{
 for(const message of ['Service invoked too many times in a short time: urlfetch.', '短時間內叫用下列服務的次數過多：urlfetch。', 'Service invoked too many times for one day: properties.', 'Failed to fetch']){
  const r=runtime();r.faults.fetchAt=1;r.faults.fetchMessage=message;const result=post(r,command('init'));
  assert.equal(result.error.code,'unavailable');assert.equal(result.error.reason,undefined);assert.equal(r.metrics.propertyWrites,0);
 }
 for(const status of [429,500,503]){const r=runtime();r.faults.authCode=status;assert.equal(post(r,command('init')).error.code,'unavailable');assert.equal(r.metrics.propertyWrites,0);}
});
test('quota before account CAS leaves balance intact; exact retry after expiry commits once',()=>{
 const r=runtime({cache:true,firebase:true});post(r,command('init'));const c=command('daily'),start=r.calls.length;
 r.faults.fetchAt=start+3;r.faults.fetchMessage=dailyError;
 assert.equal(post(r,c).error.reason,'google-urlfetch-daily');assert.equal(r.records.get('/accounts/alice.json').value.game.credits,500);
 r.properties.set('URLFETCH_DAILY_BLOCKED_UNTIL','0');assert.equal(post(r,c).state.credits,650);assert.equal(post(r,c).state.credits,650);
});
test('quota after canonical commit returns success plus notice; projections stop and later replay repairs without paying twice',()=>{
 for(const propertyWrite of [false,true]){
  const r=runtime({cache:true,firebase:true});post(r,command('init'));const c=command('daily'),start=r.calls.length;
  r.faults.fetchAt=start+4;r.faults.fetchMessage=dailyError;r.faults.propertyWrite=propertyWrite;
  const a=post(r,c);assert.equal(a.ok,true);assert.equal(a.state.credits,650);assert.equal(a.quota.scope,'owner');assert.equal(r.calls.length-start,4);
  assert.equal(r.records.get('/accounts/alice.json').value.public.receipts[c.requestId],1);
  r.faults.propertyWrite=false;r.properties.set('URLFETCH_DAILY_BLOCKED_UNTIL','0');
  assert.equal(post(r,c).state.credits,650);assert.equal(r.records.get('/monitorPlayers/alice.json').value.credits,650);
 }
});
test('normalized RTDB replay skips equivalent projections both warm and cold, with exact Properties/cache budgets',()=>{
 for(const cache of [false,true]){
  const r=runtime({cache,firebase:true});post(r,command('init'));const c=command('daily');post(r,c);
  const start=r.calls.length,before={...r.metrics};assert.equal(post(r,c).ok,true);
  assert.equal(r.calls.length-start,cache?2:5);assert.equal(r.metrics.propertyReads-before.propertyReads,2);assert.equal(r.metrics.propertyWrites-before.propertyWrites,0);
  assert.equal(r.metrics.cacheReads-before.cacheReads,cache?3:0);assert.equal(r.metrics.cacheWrites-before.cacheWrites,0);
 }
});
test('warm command and cache failure include bounded Properties and cache operations',()=>{
 for(const failed of [false,true]){
  const r=runtime({cache:true,firebase:true});post(r,command('init'));r.faults.cache=failed;
  const start=r.calls.length,before={...r.metrics};assert.equal(post(r,command('daily')).ok,true);
  assert.equal(r.calls.length-start,failed?9:6);assert.equal(r.metrics.propertyReads-before.propertyReads,2);assert.equal(r.metrics.propertyWrites-before.propertyWrites,0);
  assert.equal(r.metrics.cacheReads-before.cacheReads,3);assert.equal(r.metrics.cacheWrites-before.cacheWrites,failed?6:3);assert.equal(r.metrics.cacheRemoves-before.cacheRemoves,3);
 }
});
test('a conflicted projection store bypasses even a concurrently repopulated stale cache',()=>{
 const r=runtime({cache:true});post(r,command('init'));
 const key='projection-v1:/leaderboard/alice',stale=r.cacheValues.get(key);
 vm.runInContext("globalThis.projection=projectionStore('/leaderboard');globalThis.snapshot=projection.read('alice')",r.c);
 r.records.get('/leaderboard/alice.json').revision=99;
 assert.equal(vm.runInContext("projection.compareAndSet('alice',snapshot.etag,snapshot.value)",r.c),false);
 r.cacheValues.set(key,stale);const start=r.calls.length;
 assert.equal(vm.runInContext("projection.read('alice').etag",r.c),'99');assert.equal(r.calls.length-start,1);
});
test('invalid untrusted token claims reject before fetch, while valid-looking forgery still needs Google verification',()=>{
 for(const extra of [{aud:'other'},{iss:'other'},{sub:'bad/uid'},{sub:42},{exp:1},{exp:'9999999999'},{firebase:{sign_in_provider:'password'}}]){
  const r=runtime();assert.equal(post(r,command('init'),token(extra)).error.code,'unauthenticated');assert.equal(r.calls.length,0);
 }
 for(const payload of ['bad','bnVsbA','W10']){const r=runtime();assert.equal(post(r,command('init'),'e30.'+payload+'.test').error.code,'unauthenticated');assert.equal(r.calls.length,0);}
 const r=runtime();r.faults.authCode=400;assert.equal(post(r,command('init')).error.code,'unauthenticated');assert.equal(r.calls.length,1);assert.equal(r.records.size,0);
 const mismatch=runtime();assert.equal(post(mismatch,command('init'),token({sub:'bob'})).error.code,'unauthenticated');assert.equal(mismatch.calls.length,1);assert.equal(mismatch.records.size,0);
});
test('pure editor runtime smoke makes zero external, Properties and Cache calls',()=>{
 const r=runtime({cache:true});const result=vm.runInContext('verifyQuotaPureRuntime()',r.c);
 assert.equal(result.verified,true);assert.equal(r.calls.length,0);assert.equal(r.records.size,0);
 for(const metric of ['propertyReads','propertyWrites','cacheReads','cacheWrites','cacheRemoves'])assert.equal(r.metrics[metric],0);
});
test('health marker identifies quota backend without testing transaction availability or consuming services',()=>{
 const r=runtime({cache:true}),result=vm.runInContext('doGet()',r.c);
 assert.equal(result.service,'golden-5pk-secure-game');assert.equal(result.version,2);assert.equal(result.quotaVersion,1);
 assert.equal(result.usageVersion,1);assert.equal(result.quotaMonitorVersion,1);
 assert.equal(r.calls.length,0);assert.equal(r.metrics.propertyReads,0);assert.equal(r.metrics.cacheReads,0);
});
test('shared usage library is pinned without expanding OAuth scopes or changing the deployment identity',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../apps-script/appsscript.json',import.meta.url),'utf8'));
 assert.deepEqual(manifest.dependencies.libraries,[{userSymbol:'ArcadeUsage',libraryId:'1up9N2Fvadgl-_dZxBXxoJSpTbIFiH_6o6We62z3m3iEvYGoSTddHvCEd',version:'3',developmentMode:false}]);
 assert.deepEqual(manifest.oauthScopes,['https://www.googleapis.com/auth/script.external_request','https://www.googleapis.com/auth/firebase.database','https://www.googleapis.com/auth/userinfo.email']);
 assert.equal(manifest.webapp.executeAs,'USER_DEPLOYING');
});
test('isolated editor CAS smoke uses exactly five fetches and deletes only its synthetic fixture',()=>{
 const r=runtime({cache:true,firebase:true});r.records.set('/accounts/untouched.json',{revision:8,value:{credits:1234}});
 const before=JSON.stringify(r.records.get('/accounts/untouched.json'));
 const result=vm.runInContext('verifyQuotaIsolatedCas()',r.c);
 assert.equal(result.verified,true);assert.equal(result.cleaned,true);assert.equal(r.calls.length,5);
 assert.deepEqual(r.calls.map(c=>c.options.method),['get','put','put','get','put']);
 assert.ok(r.calls.every(c=>new URL(c.url).pathname===result.path+'.json'));assert.equal(r.records.get(result.path+'.json').value,null);
 assert.equal(JSON.stringify(r.records.get('/accounts/untouched.json')),before);assert.equal(r.metrics.propertyReads,1);assert.equal(r.metrics.propertyWrites,0);
});
test('isolated smoke stops at each quota failure without retrying or attempting cleanup after failure',()=>{
 for(let at=1;at<=5;at++){
  const r=runtime({firebase:true});r.faults.fetchAt=at;r.faults.fetchMessage=dailyError;
  assert.throws(()=>vm.runInContext('verifyQuotaIsolatedCas()',r.c),{code:'resource-exhausted'});assert.equal(r.calls.length,at);assert.equal(r.metrics.propertyWrites,1);
 }
});
test('projection cache rejects expired records and private paths; oversized Unicode falls back without caching',()=>{
 const r=runtime({cache:true,firebase:true});post(r,command('init'));
 for(const key of r.cacheValues.keys()){const value=JSON.parse(r.cacheValues.get(key));value.expiresAt=1;r.cacheValues.set(key,JSON.stringify(value));}
 const before=r.calls.length;assert.equal(post(r,command('init')).ok,true);assert.equal(r.calls.length-before,5);
 assert.throws(()=>vm.runInContext("projectionStore('/accounts')",r.c),/Not a projection path/);
 r.records.set('/monitorPlayers/oversized.json',{revision:1,value:{name:'牌'.repeat(31000)}});
 const writes=r.metrics.cacheWrites;vm.runInContext("projectionStore('/monitorPlayers').read('oversized')",r.c);assert.equal(r.metrics.cacheWrites,writes);
});
test('lost canonical write reply replays and repairs with bounded calls, never a second credit',()=>{
 for(const cache of [false,true]){
  const r=runtime({cache,firebase:true});post(r,command('init'));r.faults.afterWrite='/accounts/alice.json';const c=command('daily');
  let start=r.calls.length;assert.equal(post(r,c).error.code,'unavailable');assert.equal(r.calls.length-start,3);
  start=r.calls.length;assert.equal(post(r,c).state.credits,650);assert.equal(r.calls.length-start,cache?5:8);
  start=r.calls.length;assert.equal(post(r,c).state.credits,650);assert.equal(r.calls.length-start,cache?2:5);
 }
});
test('canonical conflict retries remain bounded and never write projections for an uncommitted operation',()=>{
 const r=runtime({cache:true,firebase:true});post(r,command('init'));r.faults.conflictPath='/accounts/alice.json';r.faults.conflicts=3;
 const start=r.calls.length,before={...r.metrics};assert.equal(post(r,command('daily')).error.code,'conflict');assert.equal(r.calls.length-start,7);
 assert.equal(r.metrics.propertyReads-before.propertyReads,2);assert.equal(r.metrics.cacheReads-before.cacheReads,0);assert.equal(r.records.get('/accounts/alice.json').value.game.credits,500);
});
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
  const r=runtime({cache,firebase:true});post(r,command('init'));vm.runInContext('serverDeck=()=>Array.from({length:52},(_,i)=>i)',r.c);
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
