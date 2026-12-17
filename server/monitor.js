import {leaderboardEntry} from '../dist/leaderboard.js';
import {sameProjection} from './projection-equality.js';

export const MONITOR_HISTORY_LIMIT=32;
const monitorSource=record=>record.migration?.unverified?'legacy-unverified':'server-authoritative';
function monitorResult(state,at){
  return state.result?{id:String(state.result.id),name:String(state.result.name),multiplier:state.result.multiplier,at,round:state.rounds}:null;
}
export function ensureMonitor(record,now,initial=null){
  if(record.monitor?.schemaVersion===1)return record;
  const credits=record.game.credits,revision=record.revision,source=monitorSource(record);
  const audit={schemaVersion:1,headRevision:revision,oldestRevision:revision,events:{}};
  if(initial){
    audit.events['slot'+(revision%MONITOR_HISTORY_LIMIT)]={revision,requestId:initial.requestId||'server-init',at:now,
      action:source==='legacy-unverified'?'legacy-migration':'initial-grant',round:record.game.rounds,
      beforeCredits:initial.beforeCredits??0,afterCredits:credits,deltaCredits:credits-(initial.beforeCredits??0),
      beforeWin:initial.beforeWin??0,afterWin:record.game.win,bet:record.game.bet,
      phaseBefore:initial.phaseBefore||'none',phaseAfter:record.game.phase,resultId:'',resultName:'',source};
  }
  return {...record,monitor:{schemaVersion:1,auditSince:now,lastAction:initial?(source==='legacy-unverified'?'legacy-migration':'initial-grant'):'monitor-baseline',
    latestResult:null,riskFlags:source==='legacy-unverified'?['legacy-unverified']:[],
    sources:{baseline:credits,spent:0,collected:0,daily:0,transferIn:0,transferOut:0,gameNet:0,unexplained:0,legacy:source==='legacy-unverified'?credits:0},audit}};
}
export function auditAction(before,after,command,now){
  const previous=before.monitor,old=before.game,next=after.game,revision=after.revision,source=monitorSource(after);
  const flags=new Set(previous.riskFlags||[]);
  if(previous.audit.headRevision!==before.revision)flags.add('audit-gap');
  const event={revision,requestId:command.requestId,at:now,action:command.action,round:next.rounds,
    beforeCredits:old.credits,afterCredits:next.credits,deltaCredits:next.credits-old.credits,
    beforeWin:old.win,afterWin:next.win,bet:next.bet,phaseBefore:old.phase,phaseAfter:next.phase,
    resultId:next.result?.id||'',resultName:next.result?.name||'',source};
  const events={...previous.audit.events,['slot'+(revision%MONITOR_HISTORY_LIMIT)]:event};
  let sources=previous.sources?{...previous.sources,transferIn:previous.sources.transferIn??0,transferOut:previous.sources.transferOut??0}:null;
  if(sources){
    if(command.action==='deal')sources.spent+=old.credits-next.credits;
    if(command.action==='collect')sources.collected+=next.credits-old.credits;
    if(command.action==='daily')sources.daily+=next.credits-old.credits;
    if(command.action==='transfer-in')sources.transferIn+=next.credits-old.credits;
    if(command.action==='transfer-out')sources.transferOut+=old.credits-next.credits;
    sources.gameNet=sources.collected-sources.spent;
    sources.unexplained=next.credits-(sources.baseline-sources.spent+sources.collected+sources.daily+sources.transferIn-sources.transferOut);
    if(!Object.values(sources).every(Number.isSafeInteger)){sources=null;flags.add('counter-overflow');}
    else if(sources.unexplained!==0)flags.add('unexplained-balance');
  }
  return {schemaVersion:1,auditSince:previous.auditSince,lastAction:command.action,sources,
    latestResult:command.action==='draw'?monitorResult(next,now):previous.latestResult||null,riskFlags:[...flags],
    audit:{schemaVersion:1,headRevision:revision,oldestRevision:Math.min(...Object.values(events).map(e=>e.revision)),events}};
}
// Explicit projections: never include game.deck, hand, receipts, or auth tokens.
export function monitorProjection(record,user){
  const m=record.monitor,s=record.game,identity=leaderboardEntry(user,record.public),flags=new Set(m.riskFlags||[]);
  if(m.audit.headRevision<record.revision)flags.add('audit-gap');
  const entry={schemaVersion:1,gameId:'golden-poker-5pk',name:identity.name,photoURL:identity.photoURL,
    credits:s.credits,bet:s.bet,win:s.win,phase:s.phase,rounds:s.rounds,doubles:s.doubles,revision:record.revision,
    updatedAt:Math.max(record.updatedAt,m.auditSince),lastAction:m.lastAction,source:monitorSource(record),
    latestResult:m.latestResult?{id:m.latestResult.id,name:m.latestResult.name,multiplier:m.latestResult.multiplier,at:m.latestResult.at,round:m.latestResult.round}:null,
    riskFlags:[...flags],auditSince:m.auditSince,auditThroughRevision:m.audit.headRevision};
  if(m.sources){
    const {baseline,spent,collected,daily,gameNet,legacy,transferIn=0,transferOut=0}=m.sources;
    const unexplained=s.credits-(baseline-spent+collected+daily+transferIn-transferOut);
    if([baseline,spent,collected,daily,gameNet,legacy,transferIn,transferOut,unexplained].every(Number.isSafeInteger))entry.sources={baseline,spent,collected,daily,transferIn,transferOut,gameNet,unexplained,legacy};
    else entry.riskFlags=[...new Set([...entry.riskFlags,'counter-overflow'])];
  }
  if(entry.sources?.unexplained)entry.riskFlags=[...new Set([...entry.riskFlags,'unexplained-balance'])];
  return entry;
}
export function auditProjection(record){
  const audit=record.monitor.audit,events={};
  for(let i=0;i<MONITOR_HISTORY_LIMIT;i++){
    const event=audit.events?.['slot'+i];if(!event)continue;
    const {revision,requestId,at,action,round,beforeCredits,afterCredits,deltaCredits,beforeWin,afterWin,bet,phaseBefore,phaseAfter,resultId,resultName,source}=event;
    events['slot'+i]={revision,requestId,at,action,round,beforeCredits,afterCredits,deltaCredits,beforeWin,afterWin,bet,phaseBefore,phaseAfter,resultId,resultName,source};
  }
  return {schemaVersion:1,headRevision:audit.headRevision,oldestRevision:audit.oldestRevision,events};
}
export function publishMonitorValue(store,uid,value,revisionField){
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid),old=snapshot.value;
    if(old&&old[revisionField]>value[revisionField])return false;
    if(old&&sameProjection(old,value))return true;
    if(!snapshot.etag)throw new Error('Monitor ETag unavailable');
    if(store.compareAndSet(uid,snapshot.etag,value))return true;
  }
  throw new Error('Monitor projection conflict');
}
export function publishMonitor(stores,user,record){
  // Publish history first: a displayed summary never promises a history revision
  // that this attempt has not published. Delayed requests cannot rewind either.
  publishMonitorValue(stores.audit,user.uid,auditProjection(record),'headRevision');
  publishMonitorValue(stores.players,user.uid,monitorProjection(record,user),'revision');
}
