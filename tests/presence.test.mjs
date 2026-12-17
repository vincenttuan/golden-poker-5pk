import test from 'node:test';import assert from 'node:assert/strict';
import {createPresence,watchPresence,isDeveloper} from '../dist/presence.js';
import {setupLeaderboard} from '../dist/leaderboard.js';
test('developer badge requires matching verified Google identity',()=>{
 const user={email:'vincenttuan@gmail.com',emailVerified:true,providerData:[{providerId:'google.com'}]};
 assert.equal(isDeveloper(user),true);
 for(const u of [null,{...user,email:'other@gmail.com'},{...user,emailVerified:false},{...user,providerData:[]}])assert.equal(isDeveloper(u),false);
});
test('multiple tabs reserve distinct fixed slots with disconnect armed first',async()=>{
 const callbacks=[],data=new Map(),armed=new Map();
 const api={ref:(_,p)=>p,get:async()=>({val:()=>({})}),onValue:(_p,fn)=>{callbacks.push(fn);return()=>{};},
  onDisconnect:p=>({set:async v=>armed.set(v.session,p),cancel:async()=>{}}),
  runTransaction:async(p,fn)=>{const next=fn(data.get(p));if(!next)return {committed:false};assert.ok(armed.has(next.session));data.set(p,next);return {committed:true};},
  set:async(p,v)=>{const old=data.get(p);if(old?.online&&old.session!==v.session)throw Error('stale');data.set(p,v);}};
 const a=createPresence(api,{},'alice'),b=createPresence(api,{},'alice');
 await Promise.all(callbacks.map(fn=>fn({val:()=>true})));assert.equal(data.size,2);
 await a.close();assert.equal([...data.values()].filter(v=>v.online).length,1);
 await b.close();assert.equal([...data.values()].filter(v=>v.online).length,0);
});
test('closing during disconnect registration cannot publish a late online record',async()=>{
 let callback,release,writes=0;
 const api={ref:(_,p)=>p,get:async()=>({val:()=>({})}),onValue:(_p,fn)=>{callback=fn;return()=>{};},onDisconnect:()=>({set:()=>new Promise(r=>release=r),cancel:async()=>{}}),runTransaction:async()=>{writes++;return{committed:true};},set:async()=>{}};
 const p=createPresence(api,{},'alice'),pending=callback({val:()=>true});await new Promise(r=>setImmediate(r));await p.close();release();await pending;assert.equal(writes,0);
});
test('developer watches only top 100 UIDs; stale callbacks cannot cross view or session boundaries',()=>{
 const watches=new Map(),stopped=[],updates=[];
 const api={ref:(_,p)=>p,onValue:(p,fn)=>{assert.ok(p.startsWith('presence/'));watches.set(p,fn);return()=>stopped.push(p);}};
 const view=watchPresence(api,{},v=>updates.push(v));view.update({a:{},b:{}});const old=watches.get('presence/a');
 watches.get('presence/b')({val:()=>({tab:true})});assert.equal(updates.at(-1).b.tab,true);
 view.update({b:{}});old({val:()=>({tab:true})});assert.equal(updates.at(-1).a,undefined);assert.ok(stopped.includes('presence/a'));
 view.update(Object.fromEntries(Array.from({length:150},(_,i)=>['u'+i,{}])));assert.equal(watches.size,102);
 view.close();const n=updates.length;watches.get('presence/u0')({val:()=>({tab:true})});assert.equal(updates.length,n);assert.equal(updates.at(-1),null);
});
test('only developer sees online indicators, unknown state stays distinct from offline',()=>{
 class Element{children=[];textContent='';listeners={};append(...nodes){this.children.push(...nodes);}replaceChildren(){this.children=[];}addEventListener(k,fn){this.listeners[k]=fn;}showModal(){this.open=true;}close(){this.open=false;this.listeners.close?.();}}
 const nodes=new Map(),document={getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},createElement:()=>new Element()};
 const ui=setupLeaderboard({document});ui.session({uid:'dev',developer:true});ui.update({a:{name:'A',credits:500},b:{name:'B',credits:300}});
 const all=e=>[e,...e.children.flatMap(all)],indicators=()=>all(nodes.get('leaderboardBody')).filter(e=>e.className?.includes('leaderboard-presence'));
 assert.deepEqual(indicators().map(e=>e.textContent),['◌ 狀態同步中','◌ 狀態同步中']);
 ui.presence({a:{one:{online:true}},b:{zero:{online:false}}});assert.deepEqual(indicators().map(e=>e.textContent),['● 在線','○ 離線']);
 ui.session({uid:'a',developer:false});ui.update({a:{credits:500}});ui.presence({a:{one:true}});assert.equal(indicators().length,0);
});
