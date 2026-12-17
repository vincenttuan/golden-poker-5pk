// Read-only verification against deployed RTDB rules. Credentials stay in memory.
// auth_variable_override downscopes owner access to the supplied rule context;
// this checks deployed authorization, not a new real user's Google login.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root='C:/Users/User/AppData/Local/npm-cache/_npx/ba4f1959e38407b5/node_modules/firebase-tools/lib';
async function main(){
 const auth=require(root+'/auth.js'),{requireAuth}=require(root+'/requireAuth.js'),{Client}=require(root+'/apiv2.js');
 await requireAuth({...auth.getGlobalDefaultAccount(),project:'golden-5pk-vincenttuan',nonInteractive:true});
 const client=new Client({urlPrefix:'https://golden-5pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app'});
 const claims={email:'vincenttuan@gmail.com',email_verified:true,firebase:{sign_in_provider:'google.com'}};
 const developer={uid:'monitor-rule-verification',token:claims};
 const contexts=[['anonymous',null],['ordinary-google',{uid:'ordinary-rule-verification',token:{...claims,email:'ordinary@example.invalid'}}],['unverified-developer',{...developer,token:{...claims,email_verified:false}}],['wrong-provider',{...developer,token:{...claims,firebase:{sign_in_provider:'password'}}}]];
 let checks=0;
 const read=async(route,context)=>{const response=await client.get(route+'.json',{queryParams:{auth_variable_override:JSON.stringify(context)}});return response.body;};
 const deny=async(route,context)=>{try{await read(route,context);}catch(error){if(/permission denied/i.test(error.message)){checks++;return;}throw error;}throw Error('Unexpected read allowed: '+route);};
 const players=await read('/monitorPlayers',developer);checks++;
 await read('/presence',developer);checks++;await read('/monitorAlerts',developer);checks++;
 const ids=Object.keys(players||{}),auditUid=ids[0]||'monitor-rule-verification';
 await read('/auditEvents/'+auditUid,developer);checks++;
 await deny('/auditEvents',developer);await deny('/accounts/'+auditUid,developer);
 for(const [,context]of contexts)for(const route of ['/monitorPlayers','/monitorPlayers/'+auditUid,'/presence','/monitorAlerts','/auditEvents/'+auditUid])await deny(route,context);
 const status=(await client.get('/serviceStatus.json')).body;
 assert.equal(status.monitorEnabled,true);assert.equal(status.monitorHistoryLimit,32);assert.deepEqual(status.monitorCapabilities,{grants:false,moderation:false,transfers:false});
 const forbidden=new Set(['deck','hand','game','idToken','accessToken','refreshToken','receipts','acks']);
 const noSecrets=value=>{if(value&&typeof value==='object')for(const [key,v]of Object.entries(value)){assert.ok(!forbidden.has(key),'Private field in projection');noSecrets(v);}};
 let auditedPlayers=0;
 for(const uid of ids){
  const summary=players[uid],audit=await read('/auditEvents/'+uid,developer),state=(await client.get('/accounts/'+uid+'/public.json')).body;
  noSecrets(summary);noSecrets(audit);assert.ok(Object.keys(audit.events||{}).length<=32);
  assert.ok(audit.headRevision>=summary.auditThroughRevision);assert.equal(summary.schemaVersion,1);
  // Another real player may advance a hand during this read; compare only the
  // same authoritative revision, and never change any player record here.
  if(summary.revision===state.revision){assert.equal(summary.credits,state.credits);assert.equal(summary.win,state.win);}
  auditedPlayers++;
 }
 const canonical=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 const deployed=(await client.get('/.settings/rules.json')).body,local=JSON.parse(fs.readFileSync(path.join(__dirname,'../database.rules.json'),'utf8'));
 assert.equal(canonical(deployed),canonical(local));
 console.log(JSON.stringify({liveRulesMatch:true,liveAuthorizationChecks:checks,mode:'downscoped-owner-read-only',monitorInitializedPlayers:auditedPlayers,historyLimit:32,gameEnabled:status.gameEnabled,privateFieldsExcluded:true,capabilities:status.monitorCapabilities}));
}
main().catch(error=>{console.error(String(error.message).replace(/Bearer\s+\S+/g,'Bearer [redacted]'));process.exitCode=1;});
