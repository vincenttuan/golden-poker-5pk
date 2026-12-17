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
 console.log(`PASS ${checks} database authorization assertions`);
}finally{await env.cleanup();}
