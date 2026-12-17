import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {plan,validate,projections} from '../server/arcade-wallet.js';
import {initializeRecord,planAction} from '../server/game.js';
import {ensureMonitor} from '../server/monitor.js';

const game='golden-poker-5pk',now=Date.parse('2026-12-17T02:00:00Z');
const fresh=(credits=500)=>{const r=initializeRecord(null,now);r.game.credits=credits;r.public.credits=credits;return r;};
function transfer(patch={}){
  const t={requestId:randomUUID(),sourceGame:game,sourceUid:'alice',sourceName:'Alice',targetGame:game,targetUid:'bob',targetName:'Bob',recipientMode:'other',amount:10,sourceRevision:0,at:now,...patch};
  return {...t,id:`${t.sourceGame}:${t.sourceUid}:${t.requestId}`};
}
const command=(action,r,payload={})=>({action,revision:r.revision,requestId:'r-'+randomUUID(),payload});
const play=(r,action,payload={})=>planAction(r,command(action,r,payload),{now:r.updatedAt+300,deck:()=>Array.from({length:52},(_,i)=>i),card:()=>6}).record;
const reject=(fn,code)=>assert.throws(fn,error=>error.code===code);
function freeze(value){if(value&&typeof value==='object'){Object.freeze(value);Object.values(value).forEach(freeze);}return value;}

test('transfer bounds, ready debit, and no input mutation or startup grant',()=>{
  for(const amount of [1,100000]){
    const r=freeze(fresh(amount)),t=freeze(transfer({amount}));
    validate(r,'outgoing',t,now);
    const p=plan(r,t,'outgoing',now);
    assert.equal(r.game.credits,amount);assert.equal(r.monitor,undefined);
    assert.equal(p.record.game.credits,0);assert.equal(p.record.revision,1);assert.equal(p.record.public.credits,0);
    assert.equal(p.receipt.beforeCredits,amount);assert.equal(p.receipt.afterCredits,0);
    assert.equal(p.record.monitor.sources.transferOut,amount);assert.equal(p.record.monitor.sources.unexplained,0);
    assert.equal(p.record.monitor.sources.daily,0);assert.deepEqual(p.record.order,[]);
    assert.equal(p.record.arcadeTransfers.outgoing[t.id],p.receipt);
  }
  for(const amount of [0,-1,1.5,100001,NaN,Infinity,'10'])reject(()=>plan(fresh(),transfer({amount}),'outgoing',now),'invalid-argument');
});
test('all supported game pairs and same-game other user; exact self target rejected',()=>{
  for(const other of ['small-mary',game,'golden-poker-7pk']){
    assert.equal(plan(fresh(),transfer({targetGame:other}),'outgoing',now).record.game.credits,490);
    assert.equal(plan(fresh(),transfer({sourceGame:other}),'incoming',now).record.game.credits,510);
  }
  reject(()=>plan(fresh(),transfer({targetUid:'alice'}),'outgoing',now),'invalid-argument');
  assert.equal(plan(fresh(),transfer({targetGame:'small-mary',targetUid:'alice',recipientMode:'self'}),'outgoing',now).record.game.credits,490);
});
test('unsafe paths, envelope mismatches, direction and UUID rejected',()=>{
  for(const patch of [{sourceUid:'a:b'},{targetUid:'a/b'},{targetUid:'a.b'},{targetUid:'x\u0000'},{requestId:'r-bad'},{sourceGame:'foreign'},{recipientMode:'any'},{sourceRevision:-1},{at:NaN}])reject(()=>plan(fresh(),transfer(patch),'outgoing',now),'invalid-argument');
  reject(()=>plan(fresh(),{...transfer(),id:'wrong'},'outgoing',now),'invalid-argument');
  reject(()=>plan(fresh(),transfer(),'sent',now),'invalid-argument');
  reject(()=>plan(fresh(),transfer({sourceGame:'small-mary'}),'outgoing',now),'invalid-argument');
});
test('insufficient credits, stale revision, active round and uncollected win rejected',()=>{
  reject(()=>plan(fresh(9),transfer(),'outgoing',now),'insufficient-funds');
  reject(()=>plan(fresh(),transfer({sourceRevision:1}),'outgoing',now),'conflict');
  const holding=play(fresh(),'deal');
  reject(()=>plan(holding,transfer({sourceRevision:holding.revision}),'outgoing',now),'failed-precondition');
  const win=play(holding,'draw',{held:Array(5).fill(true)});
  reject(()=>plan(win,transfer({sourceRevision:win.revision}),'outgoing',now),'failed-precondition');
});
test('receiving in any phase preserves all private cards, fields and pending prize',()=>{
  const holding=play(fresh(),'deal'),win=play(holding,'draw',{held:Array(5).fill(true)}),guess=play(win,'double');
  for(const r of [fresh(),holding,win,guess]){
    r.game.futurePrivate={secret:'preserve'};r.suspended=true;
    const before=structuredClone(r),p=plan(freeze(r),transfer(),'incoming',now+1000);
    assert.deepEqual(p.record.game,{...before.game,credits:before.game.credits+10});
    assert.deepEqual(r,before);assert.equal(p.record.monitor.sources.transferIn,10);
    assert.equal(p.record.monitor.sources.unexplained,0);assert.equal(p.record.monitor.latestResult?.id,before.monitor?.latestResult?.id);
  }
});
test('permanent duplicate precedes changed phase/balance/revision; mutated immutable fields rejected',()=>{
  const t=transfer(),first=plan(fresh(),t,'outgoing',now);
  const later=play(first.record,'deal');
  const duplicate=plan(later,t,'outgoing',now+2000);
  assert.equal(duplicate.record,later);assert.equal(duplicate.receipt,first.receipt);assert.equal(duplicate.duplicate,true);
  for(const patch of [{amount:11},{targetUid:'eve'},{targetGame:'small-mary'},{recipientMode:'self'},{sourceRevision:1}])reject(()=>plan(later,{...t,...patch},'outgoing',now),'request-reused');
  assert.equal(plan(later,{...t,sourceName:'Renamed',at:now+1},'outgoing',now).duplicate,true);
});
test('lost debit/credit replies retry exactly once and both sides conserve balance',()=>{
  const t=transfer({amount:123});let source=fresh(),target=fresh();
  source=plan(source,t,'outgoing',now).record; // committed, response lost
  assert.equal(plan(source,t,'outgoing',now+1).duplicate,true);
  target=plan(target,t,'incoming',now+2).record; // committed, response lost
  assert.equal(plan(target,t,'incoming',now+3).duplicate,true);
  assert.equal(source.game.credits+target.game.credits,1000);
  assert.equal(source.monitor.sources.transferOut,target.monitor.sources.transferIn);
});
test('permanent receipts survive more than 32 game/audit acknowledgements and later transfers',()=>{
  const t=transfer();let r=plan(fresh(),t,'outgoing',now).record;
  for(let i=0;i<14;i++){r=play(r,'deal');r=play(r,'draw',{held:Array(5).fill(true)});r=play(r,'collect');}
  assert.equal(Object.keys(r.monitor.audit.events).length,32);
  assert.equal(Object.keys(r.receipts).length,16);assert.equal(plan(r,t,'outgoing',now+100000).duplicate,true);
  r=plan(r,transfer({sourceRevision:r.revision,amount:5}),'outgoing',now+100001).record;
  assert.equal(Object.keys(r.arcadeTransfers.outgoing).length,2);assert.equal(r.monitor.sources.transferOut,15);
  assert.equal(r.monitor.sources.unexplained,0);assert.equal(r.monitor.sources.gameNet,14*990);
});
test('game versus debit CAS contention cannot overwrite the winner; receiving re-plans latest hand',()=>{
  const initial=fresh(),t=transfer(),debit=plan(initial,t,'outgoing',now).record;
  let stored=play(initial,'deal');const cas=(revision,next)=>{if(stored.revision!==revision)return false;stored=next;return true;};
  assert.equal(cas(initial.revision,debit),false);
  reject(()=>plan(stored,t,'outgoing',now),'conflict');
  const incoming=plan(initial,t,'incoming',now).record;assert.equal(cas(initial.revision,incoming),false);
  const replan=plan(stored,t,'incoming',now);assert.equal(cas(stored.revision,replan.record),true);
  assert.equal(stored.game.phase,'holding');assert.equal(stored.game.deck.length,47);assert.equal(stored.game.credits,500);
});
test('overflow, malformed account/receipts fail without fabricating a record',()=>{
  const r=fresh();r.revision=Number.MAX_SAFE_INTEGER;
  reject(()=>plan(r,transfer({sourceRevision:r.revision}),'outgoing',now),'out-of-range');
  reject(()=>plan(fresh(Number.MAX_SAFE_INTEGER),transfer(),'incoming',now),'out-of-range');
  const win=play(play(fresh(),'deal'),'draw',{held:Array(5).fill(true)});win.game.credits=Number.MAX_SAFE_INTEGER-win.game.win;
  reject(()=>plan(win,transfer(),'incoming',now),'out-of-range');
  for(const r of [null,{}, {...fresh(),game:{credits:500}}, {...fresh(),arcadeTransfers:[]}])reject(()=>plan(r,transfer(),'incoming',now),'data-loss');
  const t=transfer(),p=plan(fresh(),t,'outgoing',now);p.record.arcadeTransfers.outgoing[t.id].afterCredits=499;
  reject(()=>plan(p.record,t,'outgoing',now),'data-loss');
});
test('legacy baseline and subsequent game accounting retain transferred sources',()=>{
  const r=initializeRecord({...fresh().game,credits:1200},now),t=transfer({amount:200});
  let next=plan(r,t,'outgoing',now).record;next=plan(next,transfer({amount:30}),'incoming',now+300).record;
  next=play(next,'daily');next=play(next,'deal');
  const s=next.monitor.sources;
  assert.equal(s.baseline,1200);assert.equal(s.legacy,1200);assert.equal(s.transferIn,30);assert.equal(s.transferOut,200);
  assert.equal(s.gameNet,-10);assert.equal(s.daily,150);assert.equal(s.unexplained,0);
  assert.ok(next.monitor.riskFlags.includes('legacy-unverified'));
});
test('projections explicitly exclude private state and foreign transaction metadata',()=>{
  const r=plan(fresh(),{...transfer(),token:'SECRET'},'incoming',now).record;r.game.futurePrivate='SECRET';
  const values=projections(r,{uid:'bob',displayName:'Bob',photoURL:''});
  assert.deepEqual(values.map(p=>p.path),['leaderboard/bob','auditEvents/bob','monitorPlayers/bob']);
  assert.deepEqual(values.map(p=>p.revisionField),['revision','headRevision','revision']);
  assert.ok(!JSON.stringify(values).includes('SECRET'));assert.ok(!JSON.stringify(values).includes('sourceUid'));
  assert.equal(values[2].value.sources.transferIn,10);assert.equal(values[1].value.events.slot1.action,'transfer-in');
  assert.equal(r.public.arcadeTransfers,undefined);assert.equal(r.public.deck,undefined);
});
test('standalone Apps Script bundle has no imports, ambient IO, or endpoint globals',async()=>{
  const code=await readFile(new URL('../server/arcade-wallet-bundle.js',import.meta.url),'utf8');
  assert.doesNotMatch(code,/^import /m);assert.doesNotMatch(code,/UrlFetchApp|function doPost|function doGet/);
  const context={};const api=runInNewContext(code+'\nArcadeWallet5PK;',context);
  assert.deepEqual(Object.keys(api),['validate','plan','projections']);assert.deepEqual(Object.keys(context),[]);
  const t=transfer();assert.deepEqual(JSON.parse(JSON.stringify(api.plan(fresh(),t,'outgoing',now))),plan(fresh(),t,'outgoing',now));
});
