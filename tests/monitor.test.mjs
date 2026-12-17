import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {initializeRecord,planAction,applyCommand} from '../server/game.js';
import {ensureMonitor,monitorProjection,auditProjection,publishMonitor} from '../server/monitor.js';
const now=Date.parse('2026-12-17T01:00:00Z'),deck=()=>Array.from({length:52},(_,i)=>i);
const command=(action,revision=0,payload={})=>({action,revision,payload,requestId:'r-'+randomUUID()});
const user={uid:'alice',displayName:'Alice',photoURL:''};
const next=(r,action,payload={})=>planAction(r,command(action,r.revision,payload),{now:r.updatedAt+300,deck,card:()=>6}).record;
function store(){let value=null,etag=1;return {read:()=>({value,etag:String(etag)}),compareAndSet:(_id,tag,v)=>{if(tag!==String(etag))return false;value=structuredClone(v);etag++;return true;},value:()=>value};}
test('existing accounts start with a balance baseline and no fabricated transactions or altered hand',()=>{
 const r=next(initializeRecord(null,now),'deal');delete r.monitor;
 const snapshot=structuredClone(r),m=ensureMonitor(r,now+1000);
 assert.deepEqual(r,snapshot);assert.deepEqual(m.game,r.game);assert.deepEqual(m.public,r.public);assert.equal(m.revision,r.revision);
 assert.equal(m.monitor.sources.baseline,490);assert.deepEqual(m.monitor.audit.events,{});assert.equal(m.monitor.latestResult,null);
 assert.equal(ensureMonitor(m,now+2000),m);
});
test('successful actions preserve exact cash flow, latest result, and duplicate request never adds audit',()=>{
 let r=ensureMonitor(initializeRecord(null,now),now);
 r=next(r,'daily');r=next(r,'deal');const c=command('draw',r.revision,{held:Array(5).fill(true)});
 r=planAction(r,c,{now:r.updatedAt+300}).record;const won=r.monitor.latestResult;
 assert.equal(r.monitor.sources.daily,150);assert.equal(r.monitor.sources.spent,10);assert.equal(won.id,'straightFlush');
 assert.equal(planAction(r,c,{now:r.updatedAt+300}).record,r);
 r=next(r,'collect');assert.equal(r.monitor.sources.collected,1000);assert.equal(r.monitor.sources.unexplained,0);assert.equal(r.monitor.sources.gameNet,990);
 r=next(r,'deal');assert.deepEqual(r.monitor.latestResult,won);assert.equal(r.game.result,null);
 const event=r.monitor.audit.events['slot'+r.revision];assert.equal(event.deltaCredits,-10);assert.equal(event.beforeCredits-event.afterCredits,10);
});
test('history stays exactly 32 events after many rounds; source counters survive ring eviction',()=>{
 let r=ensureMonitor(initializeRecord(null,now),now);
 for(let i=0;i<70;i++){r=next(r,'deal');r=next(r,'draw',{held:Array(5).fill(true)});r=next(r,'collect');}
 const a=auditProjection(r);assert.equal(Object.keys(a.events).length,32);assert.equal(a.headRevision,210);assert.equal(a.oldestRevision,179);
 assert.equal(r.monitor.sources.spent,700);assert.equal(r.monitor.sources.collected,70000);assert.equal(r.monitor.sources.unexplained,0);
 assert.ok(JSON.stringify(r.monitor).length<22000);
});
test('private and future fields cannot leak through monitoring projections',()=>{
 let r=next(initializeRecord(null,now),'deal');r=next(r,'draw',{held:Array(5).fill(true)});
 r.monitor.latestResult.deck='SECRET';r.monitor.sources.token='SECRET';r.monitor.audit.events.slot1.token='SECRET';r.monitor.token='SECRET';
 const summary=monitorProjection(r,user),audit=auditProjection(r);
 assert.ok(!JSON.stringify({summary,audit}).includes('SECRET'));assert.equal(summary.hand,undefined);assert.equal(summary.deck,undefined);
 assert.equal(summary.credits,r.game.credits);assert.equal(summary.auditThroughRevision,r.revision);
});
test('projection failures can repair from canonical audit and delayed revisions cannot roll back either path',()=>{
 const stores={audit:store(),players:store()},a=next(initializeRecord(null,now),'deal'),b=next(a,'draw',{held:Array(5).fill(true)});
 publishMonitor(stores,user,b);publishMonitor(stores,user,a);
 assert.equal(stores.players.value().revision,b.revision);assert.equal(stores.audit.value().headRevision,b.revision);
 const failed={audit:{read:()=>{throw Error('offline');}},players:{read:()=>assert.fail('summary must not claim unpublished audit')}};
 assert.throws(()=>publishMonitor(failed,user,b));assert.equal(b.monitor.audit.headRevision,b.revision);
 publishMonitor(stores,user,b);assert.equal(stores.players.value().auditThroughRevision,b.revision);
});
test('projection CAS races retry boundedly; missing ETags never allow blind overwrite',()=>{
 let attempts=0;const r=ensureMonitor(initializeRecord(null,now),now);
 assert.throws(()=>publishMonitor({audit:{read:()=>({value:null,etag:'x'}),compareAndSet:()=>{attempts++;return false;}}},user,r),/conflict/);assert.equal(attempts,3);
 assert.throws(()=>publishMonitor({audit:{read:()=>({value:null}),compareAndSet:()=>assert.fail()}},user,r),/ETag/);
});
test('legacy baseline is visibly unverified; missing audit revisions and unexplained balance are flagged',()=>{
 let r=ensureMonitor(initializeRecord({...initializeRecord(null,now).game,credits:1200},now),now);
 assert.equal(monitorProjection(r,user).source,'legacy-unverified');assert.equal(r.monitor.sources.legacy,1200);
 r={...r,revision:3,game:{...r.game,credits:1300}};r=next(r,'deal');
 assert.ok(r.monitor.riskFlags.includes('audit-gap'));assert.ok(r.monitor.riskFlags.includes('unexplained-balance'));assert.equal(r.monitor.sources.unexplained,100);
});
test('counter overflow disables source totals without failing a legitimate game command',()=>{
 let r=ensureMonitor(initializeRecord(null,now),now);r.monitor.sources.spent=Number.MAX_SAFE_INTEGER;
 r=next(r,'deal');assert.equal(r.game.credits,490);assert.equal(r.monitor.sources,null);assert.ok(r.monitor.riskFlags.includes('counter-overflow'));
});
test('game actions preserve transfer totals without treating transfers as game profit or unexplained balance',()=>{
 let r=ensureMonitor(initializeRecord(null,now),now);
 r.monitor.sources.transferIn=1000;r.monitor.sources.transferOut=200;r.game.credits=1300;
 assert.equal(monitorProjection(r,user).sources.unexplained,0);
 r=next(r,'deal');assert.equal(r.monitor.sources.transferIn,1000);assert.equal(r.monitor.sources.transferOut,200);
 assert.equal(r.monitor.sources.gameNet,-10);assert.equal(r.monitor.sources.unexplained,0);
 assert.ok(!r.monitor.riskFlags.includes('unexplained-balance'));
});
test('pre-transfer monitor records default missing transfer counters to zero without resetting baseline',()=>{
 let r=ensureMonitor(initializeRecord(null,now),now);delete r.monitor.sources.transferIn;delete r.monitor.sources.transferOut;
 assert.equal(monitorProjection(r,user).sources.transferIn,0);assert.equal(monitorProjection(r,user).sources.transferOut,0);
 r=next(r,'daily');assert.equal(r.monitor.sources.baseline,500);assert.equal(r.monitor.sources.unexplained,0);
});
test('new init writes grant audit once, while existing init only adds missing monitoring metadata',()=>{
 const s=store(),c=command('init');s.legacy=()=>null;let committed;
 applyCommand(s,'alice',c,{now,onRecord:r=>committed=r});assert.equal(committed.monitor.audit.events.slot0.action,'initial-grant');
 assert.equal(committed.monitor.audit.events.slot0.requestId,c.requestId);
 const saved=JSON.stringify(s.value());applyCommand(s,'alice',c,{now:now+1000});assert.equal(JSON.stringify(s.value()),saved);
 const old=structuredClone(s.value());delete old.monitor;old.revision=20;old.game.credits=777;s.compareAndSet('alice',s.read().etag,old);
 applyCommand(s,'alice',c,{now:now+2000});assert.equal(s.value().game.credits,777);assert.equal(s.value().revision,20);assert.deepEqual(s.value().monitor.audit.events,{});
});
