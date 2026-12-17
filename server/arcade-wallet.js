import {normalizeState,validSaved} from '../dist/engine.js';
import {GameError,publicState} from './game.js';
import {ensureMonitor,auditAction,auditProjection,monitorProjection} from './monitor.js';
import {leaderboardEntry} from '../dist/leaderboard.js';

const walletGame='golden-poker-5pk';
const walletGames=new Set(['small-mary',walletGame,'golden-poker-7pk']);
const walletFields=['id','requestId','sourceGame','sourceUid','sourceName','targetGame','targetUid','targetName','recipientMode','amount','sourceRevision','at'];
const walletFail=(code,message)=>{throw new GameError(code,message);};
const walletOwn=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const walletKey=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[.:#$\[\]/\u0000-\u001f\u007f]/.test(value);
const walletInteger=value=>Number.isSafeInteger(value)&&value>=0;
function walletFingerprint(t){return JSON.stringify([t.sourceGame,t.sourceUid,t.targetGame,t.targetUid,t.recipientMode,t.amount,t.sourceRevision]);}
function walletEnvelope(t,direction,now){
  if(!t||!['outgoing','incoming'].includes(direction)||!walletGames.has(t.sourceGame)||!walletGames.has(t.targetGame)||
    !walletKey(t.sourceUid)||!walletKey(t.targetUid)||typeof t.requestId!=='string'||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(t.requestId)||
    t.id!==`${t.sourceGame}:${t.sourceUid}:${t.requestId}`||!['self','other'].includes(t.recipientMode)||
    !Number.isSafeInteger(t.amount)||t.amount<1||t.amount>100000||!walletInteger(t.sourceRevision)||!walletInteger(t.at)||!walletInteger(now)||
    !['sourceName','targetName'].every(k=>typeof t[k]==='string'&&t[k].length<=200))walletFail('invalid-argument','轉帳格式錯誤。');
  if((direction==='outgoing'?t.sourceGame:t.targetGame)!==walletGame)walletFail('invalid-argument','轉帳遊戲不相符。');
  if(t.sourceGame===t.targetGame&&t.sourceUid===t.targetUid)walletFail('invalid-argument','不能轉帳給同一遊戲的自己。');
}
function walletDuplicate(record,t,direction){
  const receipts=record?.arcadeTransfers?.[direction];
  if(!receipts||!walletOwn(receipts,t.id))return null;
  const receipt=receipts[t.id];
  if(!receipt||receipt.id!==t.id||receipt.requestId!==t.requestId||receipt.direction!==direction||walletFingerprint(receipt)!==walletFingerprint(t))walletFail('request-reused','轉帳識別碼已被其他內容使用。');
  if(!walletInteger(receipt.beforeCredits)||!walletInteger(receipt.afterCredits)||!walletInteger(receipt.revision)||
    receipt.afterCredits-receipt.beforeCredits!==(direction==='incoming'?t.amount:-t.amount))walletFail('data-loss','轉帳紀錄需要檢查。');
  return receipt;
}
// Pure preflight. The coordinator verifies identity, account ownership and new
// transfer suspension flags. Accepted incoming delivery never checks live phase.
export function validate(record,direction,transfer,now){
  walletEnvelope(transfer,direction,now);
  if(walletDuplicate(record,transfer,direction))return;
  if(!record||record.schema!==2||!walletInteger(record.revision)||!walletInteger(record.game?.credits)||!walletInteger(record.game?.win)||!validSaved(normalizeState(record.game)))walletFail('data-loss','雲端帳戶需要檢查。');
  for(const map of [record.arcadeTransfers,record.arcadeTransfers?.outgoing,record.arcadeTransfers?.incoming]){
    if(map!==undefined&&map!==null&&(typeof map!=='object'||Array.isArray(map)))walletFail('data-loss','轉帳紀錄需要檢查。');
  }
  if(!Number.isSafeInteger(record.revision+1))walletFail('out-of-range','帳戶版本超過可處理範圍。');
  const game=record.game;
  if(direction==='outgoing'){
    if(record.revision!==transfer.sourceRevision)walletFail('conflict','積分已更新，請重新確認轉帳。');
    if(game.phase!=='ready'||game.win!==0)walletFail('failed-precondition','請先完成牌局並收分。');
    if(game.credits<transfer.amount)walletFail('insufficient-funds','可轉出的積分不足。');
  }else if(!Number.isSafeInteger(game.credits+transfer.amount)||!Number.isSafeInteger(game.credits+transfer.amount+game.win))walletFail('out-of-range','收款帳戶積分超過可處理範圍。');
}
export function plan(record,transfer,direction,now){
  validate(record,direction,transfer,now);
  const duplicate=walletDuplicate(record,transfer,direction);
  if(duplicate)return {record,receipt:duplicate,duplicate:true};
  const before=ensureMonitor(record,now),revision=before.revision+1;
  const credits=before.game.credits+(direction==='incoming'?transfer.amount:-transfer.amount);
  const receipt=Object.fromEntries(walletFields.map(key=>[key,transfer[key]]));
  Object.assign(receipt,{direction,beforeCredits:before.game.credits,afterCredits:credits,revision});
  const next={...before,revision,updatedAt:now,game:{...before.game,credits},
    arcadeTransfers:{...before.arcadeTransfers,[direction]:{...before.arcadeTransfers?.[direction],[transfer.id]:receipt}}};
  next.monitor=auditAction(before,next,{action:direction==='incoming'?'transfer-in':'transfer-out',requestId:transfer.requestId},now);
  next.public=publicState(next);
  return {record:next,receipt,duplicate:false};
}
export function projections(record,profile){
  if(!profile||!walletKey(profile.uid))walletFail('invalid-argument','玩家識別碼錯誤。');
  return [
    {path:'leaderboard/'+profile.uid,value:leaderboardEntry(profile,record.public),revisionField:'revision'},
    {path:'auditEvents/'+profile.uid,value:auditProjection(record),revisionField:'headRevision'},
    {path:'monitorPlayers/'+profile.uid,value:monitorProjection(record,profile),revisionField:'revision'}
  ];
}
