import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';
const source=readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
function runtime(){
 const records=new Map(),calls=[],properties=new Map([['DRAW_SECRET','test-secret'],['GAME_ENABLED','true']]);
 const c=vm.createContext({console,Date,Intl,Uint32Array,JSON,Map,Set,ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k),setProperty:(k,v)=>properties.set(k,v)})},
 ScriptApp:{getOAuthToken:()=>'owner-test-token'},
 Utilities:{getUuid:randomUUID,computeHmacSha256Signature:(s,key)=>Array.from(createHmac('sha256',key).update(s).digest()),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString()})},
 UrlFetchApp:{fetch:(url,o)=>{
  calls.push({url,options:o});let code=200,value,etag;
  if(url.includes('accounts:lookup')){value={users:[{localId:'alice',displayName:'Alice',photoUrl:'https://lh3.googleusercontent.com/a/test',emailVerified:true,providerUserInfo:[{providerId:'google.com'}]}]};}
  else{const parsed=new URL(url),key=parsed.pathname,old=records.get(key);etag=String(old?.revision||0);
   if(o.method==='put'){if(o.headers['if-match']!==etag){code=412;value=old?.value||null;}else{value=JSON.parse(o.payload);records.set(key,{value,revision:Number(etag)+1});etag=String(Number(etag)+1);}}
   else if(parsed.searchParams.get('shallow')==='true'){assert.equal(o.headers['X-Firebase-ETag'],undefined,'shallow reads cannot request ETags');const prefix=key.replace(/\.json$/,'/');value=Object.fromEntries([...records.keys()].filter(k=>k.startsWith(prefix)).map(k=>[k.slice(prefix.length).replace(/\.json$/,''),true]));}
   else value=old?.value||null;
  }
  return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(value),getAllHeaders:()=>({ETag:etag})};
 }}});vm.runInContext(source,c);return {c,calls,records,properties};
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
