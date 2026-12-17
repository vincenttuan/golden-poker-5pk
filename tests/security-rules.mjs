import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {ref,set,get,update,query,orderByChild,limitToLast} from 'firebase/database';import {readFile} from 'node:fs/promises';
const env=await initializeTestEnvironment({projectId:'demo-golden-5pk',database:{host:'127.0.0.1',port:9138,rules:await readFile(new URL('../database.rules.json',import.meta.url),'utf8')}});
const claims={email_verified:true,firebase:{sign_in_provider:'google.com'}};let checks=0;
try{
 await env.withSecurityRulesDisabled(c=>set(ref(c.database()),{accounts:{alice:{public:{credits:1000},game:{deck:[1,2,3]}},bob:{public:{credits:1000}}},players:{alice:{credits:1000,deck:[1]}},leaderboard:{alice:{name:'Alice',credits:1000,revision:0}},serviceStatus:{gameEnabled:false}}));
 const alice=env.authenticatedContext('alice',claims).database();
 const clients=[alice,env.unauthenticatedContext().database(),env.authenticatedContext('alice',{...claims,email_verified:false}).database(),env.authenticatedContext('alice',{...claims,firebase:{sign_in_provider:'password'}}).database()];
 for(const db of clients){
  for(const path of ['accounts','accounts/alice','accounts/alice/game','accounts/bob/public','players/alice','players','backendChecks','leaderboard','leaderboard/alice']){await assertFails(get(ref(db,path)));checks++;}
  for(const path of ['accounts/alice/public/credits','accounts/alice/game','accounts/new','players/alice','serviceStatus','backendChecks','leaderboard/alice','leaderboard/alice/credits'])for(const value of [999999,null]){await assertFails(set(ref(db,path),value));checks++;}
  await assertFails(update(ref(db),{'accounts/alice/public/credits':900,'accounts/bob/public/credits':1100}));checks++;
  await assertSucceeds(get(ref(db,'serviceStatus')));checks++;
 }
 await assertSucceeds(get(ref(alice,'accounts/alice/public')));checks++;
 for(const db of clients.slice(1)){await assertFails(get(ref(db,'accounts/alice/public')));checks++;}
 await assertSucceeds(get(query(ref(alice,'leaderboard'),orderByChild('credits'),limitToLast(100))));checks++;
 await assertFails(get(query(ref(alice,'leaderboard'),orderByChild('credits'),limitToLast(101))));checks++;
 await assertFails(get(query(ref(alice,'leaderboard'),orderByChild('name'),limitToLast(100))));checks++;
 for(const db of clients.slice(1)){await assertFails(get(query(ref(db,'leaderboard'),orderByChild('credits'),limitToLast(100))));checks++;}
 const developer=env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com'}).database();
 const online={session:'00000000-0000-4000-8000-000000000001',online:true},otherSession={session:'00000000-0000-4000-8000-000000000002',online:true};
 await assertSucceeds(set(ref(alice,'presence/alice/0'),online));checks++;
 await assertSucceeds(get(ref(alice,'presence/alice')));checks++;
 await assertSucceeds(get(ref(developer,'presence/alice')));checks++;
 for(const db of clients){await assertFails(get(ref(db,'presence')));checks++;}
 await assertSucceeds(get(ref(developer,'presence')));checks++;
 for(const db of clients){await assertFails(get(ref(db,'presence/bob')));checks++;await assertFails(set(ref(db,'presence/bob/0'),online));checks++;}
 for(const db of clients.slice(1)){await assertFails(set(ref(db,'presence/alice/1'),online));checks++;}
 for(const value of [true,123,'online',{...online,credits:99999},{online:true}]){await assertFails(set(ref(alice,'presence/alice/1'),value));checks++;}
 for(let i=1;i<8;i++){await assertSucceeds(set(ref(alice,'presence/alice/'+i),online));checks++;}
 await assertFails(set(ref(alice,'presence/alice/8'),online));checks++;
 await assertFails(set(ref(alice,'presence/alice/0'),otherSession));checks++;
 await assertSucceeds(set(ref(alice,'presence/alice/0'),{...online,online:false}));checks++;
 await assertSucceeds(set(ref(alice,'presence/alice/0'),otherSession));checks++;
 await assertFails(set(ref(alice,'presence/alice/0'),{...online,online:false}));checks++;
 await assertFails(set(ref(alice,'presence/alice/0'),null));checks++;
 for(const extra of [{email_verified:false},{firebase:{sign_in_provider:'password'}},{email:'other@gmail.com'}]){
  const db=env.authenticatedContext('impostor',{...claims,email:'vincenttuan@gmail.com',...extra}).database();await assertFails(get(ref(db,'presence/alice')));checks++;
 }
 await assertFails(set(ref(developer,'presence/alice/0'),online));checks++;

 const monitorPaths=['monitorPlayers','monitorPlayers/alice','monitorAlerts','auditEvents/alice'];
 const badMonitors=[...clients,env.authenticatedContext('spoof',{...claims,email:'other@gmail.com'}).database(),env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com',email_verified:false}).database(),env.authenticatedContext('dev',{...claims,email:'vincenttuan@gmail.com',firebase:{sign_in_provider:'password'}}).database()];
 await env.withSecurityRulesDisabled(c=>update(ref(c.database()),{'monitorPlayers/alice':{schemaVersion:1,credits:500,revision:1},'auditEvents/alice':{schemaVersion:1,headRevision:1,oldestRevision:1,events:{slot1:{deltaCredits:-10}}},'monitorAlerts/example':{kind:'test'}}));
 for(const path of monitorPaths){
  await assertSucceeds(get(ref(developer,path)));checks++;
  for(const db of badMonitors){await assertFails(get(ref(db,path)));checks++;}
  for(const db of [...badMonitors,developer])for(const value of [null,{credits:99999}]){await assertFails(set(ref(db,path),value));checks++;}
 }
 for(const db of [...badMonitors,developer]){
  await assertFails(get(ref(db,'auditEvents')));checks++;
  await assertFails(get(ref(db,'accounts/alice/monitor')));checks++;
  await assertFails(update(ref(db),{'monitorPlayers/alice/credits':99999,'auditEvents/alice/events/slot1/deltaCredits':99999}));checks++;
 }
 console.log(`PASS ${checks} database authorization assertions`);
}finally{await env.cleanup();}
