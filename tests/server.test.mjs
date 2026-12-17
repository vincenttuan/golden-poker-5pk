import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {initializeRecord,planAction,applyCommand,validateCommand} from '../server/game.js';
import {freshState,deal} from '../dist/engine.js';
const cmd=(action,revision=0,payload={},requestId='r-'+randomUUID())=>({action,revision,payload,requestId});
const env={now:Date.parse('2026-12-17T04:00:00Z'),deck:()=>Array.from({length:52},(_,i)=>i),card:()=>6};
const apply=(r,c,extra={})=>planAction(r,c,{...env,now:Math.max(env.now,r.updatedAt+300),...extra}).record;
test('server first grant once; player projection hides all private data',()=>{
  const r=initializeRecord(null,env.now);assert.equal(r.game.credits,500);
  assert.equal(planAction(r,cmd('init'),env).duplicate,true);
  const d=apply(r,cmd('deal'));assert.equal(d.game.deck.length,47);assert.equal(d.public.deck,undefined);
  assert.equal(d.public.game,undefined);assert.equal(d.public.receipts[d.order[0]],1);assert.equal(d.public.receipts[d.order[0]]?.fingerprint,undefined);
});
test('duplicate deal, mismatched request payload and stale revisions',()=>{
  const r=initializeRecord(null,env.now),c=cmd('deal'),d=apply(r,c);
  assert.equal(d.game.credits,490);assert.equal(planAction(d,c,env).duplicate,true);
  assert.throws(()=>apply(d,{...c,action:'daily'}),{code:'request-reused'});
  assert.throws(()=>apply(d,cmd('draw',0,{held:Array(5).fill(true)})),{code:'conflict'});
});
test('client cannot set balance, random cards, uid, clock, or prototype keys',()=>{
  for(const p of [{credits:99999},{now:0},{deck:[1]},{uid:'other'}])assert.throws(()=>validateCommand(cmd('deal',0,p)));
  for(const c of [{...cmd('deal'),uid:'other'},cmd('__proto__'),cmd('deal',-1),cmd('draw',0,{held:Array(5).fill(1)}),cmd('guess',0,{choice:'seven'})])assert.throws(()=>validateCommand(c));
});
test('phase checks reject repeat payout and double above five',()=>{
  let r=apply(initializeRecord(null,env.now),cmd('deal'));
  assert.throws(()=>apply(r,cmd('deal',1)),{code:'failed-precondition'});
  r=apply(r,cmd('draw',1,{held:Array(5).fill(true)}));assert.equal(r.game.win,1000);
  for(let i=0;i<5;i++){r=apply(r,cmd('double',r.revision));r=apply(r,cmd('guess',r.revision,{choice:'big'}));}
  assert.throws(()=>apply(r,cmd('double',r.revision)),{code:'failed-precondition'});
  r=apply(r,cmd('collect',r.revision));assert.equal(r.game.credits,32490);
  assert.throws(()=>apply(r,cmd('collect',r.revision)),{code:'failed-precondition'});
});
test('receipt size stays bounded; evicted requests cannot debit again',()=>{
  let r=initializeRecord(null,env.now);const first=cmd('deal');r=apply(r,first);
  for(let i=0;i<20;i++){
    if(r.game.phase==='holding')r=apply(r,cmd('draw',r.revision,{held:Array(5).fill(true)}));
    else if(r.game.phase==='win')r=apply(r,cmd('collect',r.revision));else r=apply(r,cmd('deal',r.revision));
  }
  assert.equal(Object.keys(r.receipts).length,16);assert.equal(r.order.length,16);
  assert.throws(()=>apply(r,first),{code:'conflict'});assert.ok(JSON.stringify({...r,monitor:undefined}).length<7000);
});
test('daily uses server Taiwan midnight; duplicate grant denied',()=>{
  let r=initializeRecord(null,env.now);const before=Date.parse('2026-12-17T15:59:59Z');
  r=apply(r,cmd('daily'),{now:before});assert.equal(r.game.credits,650);
  assert.throws(()=>apply(r,cmd('daily',1),{now:before+500}),{code:'already-claimed'});
  r=apply(r,cmd('daily',1),{now:before+1001});assert.equal(r.game.credits,800);
});
test('existing balance and prior daily claim survive grant changes; next day adds only 150',()=>{
  const store=memoryStore(),before=Date.parse('2026-12-17T15:59:59Z');
  const record=initializeRecord({...freshState(),credits:1200,lastDaily:'2026-12-17'},before);
  store.records.set('existing',{value:record,etag:1});
  assert.equal(applyCommand(store,'existing',cmd('init'),{...env,now:before}).credits,1200);
  assert.throws(()=>applyCommand(store,'existing',cmd('daily'),{...env,now:before}),{code:'already-claimed'});
  assert.equal(applyCommand(store,'existing',cmd('daily'),{...env,now:before+1001}).credits,1350);
});
test('legacy retains balance; exposed unfinished deck refunded and never reused',()=>{
  const old=deal({...freshState(),credits:1000},env.deck());const r=initializeRecord(old,env.now);
  assert.equal(r.game.credits,1000);assert.equal(r.game.phase,'ready');assert.equal(r.game.deck.length,0);assert.equal(r.migration.unverified,true);
  const winning={...old,phase:'win',win:50};assert.equal(initializeRecord(winning,env.now).game.credits,1040);
  assert.throws(()=>initializeRecord({...old,credits:-1},env.now),{code:'migration-required'});
});
function memoryStore(){const records=new Map(),counts={reads:0,writes:0,legacy:0};return {records,counts,
  read(uid){counts.reads++;const r=records.get(uid);return {value:r?.value||null,etag:r?.etag||0};},
  legacy(){counts.legacy++;return null;},compareAndSet(uid,tag,value){counts.writes++;const old=records.get(uid);if((old?.etag||0)!==tag)return false;records.set(uid,{value,etag:tag+1});return true;}};}
test('CAS collision same UID loses no credit and duplicate request succeeds once',()=>{
  const store=memoryStore(),init=cmd('init');applyCommand(store,'a',init,env);
  const cas=store.compareAndSet.bind(store),c=cmd('deal');let raced=false;
  store.compareAndSet=(uid,tag,value)=>{if(!raced){raced=true;applyCommand({...store,compareAndSet:cas},uid,c,env);}return cas(uid,tag,value);};
  const result=applyCommand(store,'a',c,env);assert.equal(result.credits,490);assert.equal(result.revision,1);
});
test('1000 accounts each require constant two account operations; no shared lock',()=>{
  const store=memoryStore();for(let i=0;i<1000;i++)applyCommand(store,'u'+i,cmd('init'),env);
  store.counts.reads=store.counts.writes=store.counts.legacy=0;
  for(let i=0;i<1000;i++)applyCommand(store,'u'+i,cmd('deal'),env);
  assert.deepEqual(store.counts,{reads:1000,writes:1000,legacy:0});
  for(const r of store.records.values())assert.equal(r.value.public.credits,490);
});
test('CAS retry bounded and missing ETag cannot silently overwrite (adapter guard)',()=>{
  const store=memoryStore();store.compareAndSet=()=>false;
  assert.throws(()=>applyCommand(store,'a',cmd('init'),env),{code:'conflict'});assert.equal(store.counts.reads,3);
});
