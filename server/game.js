import {MAX_BET,freshState,normalizeState,validSaved,deal,draw,collect,startDouble,guess,claimDaily,taiwanDate} from '../dist/engine.js';
import {ensureMonitor,auditAction} from './monitor.js';

export class GameError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new GameError(code,message);};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const actions=new Set(['init','deal','draw','collect','double','guess','daily']);
export function validateCommand(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['action','payload','revision','requestId'].includes(k))||!actions.has(c.action)||
    !Number.isSafeInteger(c.revision)||c.revision<0||typeof c.requestId!=='string'||!/^r-[a-f0-9-]{36}$/.test(c.requestId))fail('invalid-argument','操作格式錯誤。');
  const p=c.payload;
  if(!p||typeof p!=='object'||Array.isArray(p))fail('invalid-argument','操作資料錯誤。');
  const keys=Object.keys(p);
  if(c.action==='deal'){
    // Empty payload remains compatible with old clients and pending requests.
    if(keys.length&&(keys.length!==1||keys[0]!=='bet'||!Number.isSafeInteger(p.bet)||p.bet<=0||p.bet>MAX_BET))fail('invalid-argument','押分必須是正整數，不能超過可處理範圍。');
  }else if(c.action==='draw'){
    if(keys.length!==1||keys[0]!=='held'||!Array.isArray(p.held)||p.held.length!==5||p.held.some(v=>typeof v!=='boolean'))fail('invalid-argument','保牌資料錯誤。');
  }else if(c.action==='guess'){
    if(keys.length!==1||keys[0]!=='choice'||!['big','small'].includes(p.choice))fail('invalid-argument','請選擇大或小。');
  }else if(keys.length)fail('invalid-argument','不接受自訂分數、時間或牌面。');
  return c;
}
export function publicState(record){
  const s=normalizeState(record.game),result=s.result;
  // Explicit allow-list: future private fields cannot leak through object spread.
  return {version:2,credits:s.credits,bet:s.bet,phase:s.phase,hand:s.hand,held:s.held,win:s.win,result,
    rounds:s.rounds,doubles:s.doubles,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome,lastDaily:s.lastDaily,
    revision:record.revision,updatedAt:record.updatedAt,receipts:record.acks||{},migrated:!!record.migration};
}
export function initializeRecord(legacy,now){
  let game=freshState(),migration=null;
  if(legacy){
    const s=normalizeState(legacy);
    if(!validSaved(s)||s.bet!==10||s.credits>1e9||s.win>80000||typeof s.lastDaily!=='string'||(s.lastDaily&&!/^\d{4}-\d{2}-\d{2}$/.test(s.lastDaily)))fail('migration-required','舊存檔需要檢查，原資料已保留。');
    // Prototype decks were browser-readable: never continue them as trusted games.
    const settlement=['win','guess'].includes(s.phase)?s.win:s.phase==='holding'?10:0;
    game={...game,credits:s.credits+settlement,rounds:s.rounds,lastDaily:s.lastDaily};
    migration={source:'client-prototype',unverified:true,at:now,previousPhase:s.phase,settlement};
  }
  const record={schema:2,game,revision:0,createdAt:now,updatedAt:now,receipts:{},acks:{},order:[],migration};
  record.public=publicState(record);return record;
}
export function planAction(record,command,env){
  const c=validateCommand(command),fingerprint=JSON.stringify([c.action,c.revision,c.payload]);
  record=ensureMonitor(record,env.now);
  if(c.action==='init')return {record,duplicate:true};
  if(own(record.receipts||{},c.requestId)){
    if(record.receipts[c.requestId].fingerprint!==fingerprint)fail('request-reused','操作識別碼已被使用。');
    return {record,duplicate:true};
  }
  if(record.revision!==c.revision)fail('conflict','另一個視窗已更新牌局，已同步最新進度。');
  if(record.lastActionAt&&env.now-record.lastActionAt<220)fail('rate-limited','操作太快，請稍候再試。');
  let s=normalizeState(record.game);
  if(!validSaved(s))fail('data-loss','雲端牌局需要檢查。');
  const phases={deal:['ready'],draw:['holding'],collect:['win','guess'],double:['win'],guess:['win','guess'],daily:['ready']};
  if(!phases[c.action].includes(s.phase))fail('failed-precondition','目前牌局不能執行這個操作。');
  if(c.action==='deal'){
    if(s.credits<=0)fail('failed-precondition','積分不足，請先領取每日獎勵。');
    s=deal(s,env.deck(),c.payload.bet??s.bet);
  }else if(c.action==='draw')s=draw({...s,held:c.payload.held});
  else if(c.action==='collect')s=collect(s);
  else if(c.action==='double'){
    if(s.doubles>=5)fail('failed-precondition','已比大小五次，請收分。');
    s=startDouble(s);
  }else if(c.action==='guess'){
    if(s.doubles>=5)fail('failed-precondition','已比大小五次，請收分。');
    s=guess(s,c.payload.choice,env.card());
  }
  else {
    if(s.lastDaily===taiwanDate(env.now))fail('already-claimed','今天已經領過每日獎勵。');
    s=claimDaily(s,env.now);
  }
  if(!validSaved(s))fail('out-of-range','積分超過可處理範圍，請聯絡開發者。');
  const revision=record.revision+1,receipts={...record.receipts},acks={...record.acks},order=[...(record.order||[])];
  receipts[c.requestId]={fingerprint,revision};acks[c.requestId]=revision;order.push(c.requestId);
  // Constant upper bound on receipt lookup/serialization/storage. Evicted replays
  // still fail the monotonic revision check, so eviction never allows double debit.
  if(order.length>16){const old=order.shift();delete receipts[old];delete acks[old];}
  const next={...record,game:s,revision,updatedAt:env.now,lastActionAt:env.now,receipts,acks,order};
  next.monitor=auditAction(record,next,c,env.now);
  next.public=publicState(next);return {record:next,duplicate:false};
}

// Account-local optimistic transaction; no ScriptLock and no all-player queries.
export function applyCommand(store,uid,command,env){
  validateCommand(command);
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid);let record=snapshot.value;
    if(!record){
      if(command.action!=='init')fail('failed-precondition','請重新載入遊戲。');
      const legacy=store.legacy(uid);
      record=ensureMonitor(initializeRecord(legacy,env.now),env.now,{requestId:command.requestId,beforeCredits:legacy?.credits||0,beforeWin:legacy?.win||0,phaseBefore:legacy?.phase||'none'});
    }else if(record.schema!==2)fail('data-loss','存檔版本不相容。');
    const planned=planAction(record,command,env);
    if(snapshot.value&&planned.duplicate&&planned.record===snapshot.value){env.onRecord?.(planned.record);return planned.record.public;}
    if(store.compareAndSet(uid,snapshot.etag,planned.record)){env.onRecord?.(planned.record);return planned.record.public;}
  }
  fail('conflict','同一帳號有其他操作，請重試原操作。');
}
