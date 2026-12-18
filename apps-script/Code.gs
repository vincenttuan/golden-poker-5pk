// Generated; edit server sources, then run node scripts/build-apps-script.mjs
const PAYTABLE = [
  {id:'royal', name:'同花大順', en:'ROYAL FLUSH', multiplier:1000},
  {id:'straightFlush', name:'同花順', en:'STRAIGHT FLUSH', multiplier:100},
  {id:'four', name:'四條', en:'FOUR OF A KIND', multiplier:40},
  {id:'fullHouse', name:'葫蘆', en:'FULL HOUSE', multiplier:10},
  {id:'flush', name:'同花', en:'FLUSH', multiplier:7},
  {id:'straight', name:'順子', en:'STRAIGHT', multiplier:5},
  {id:'threeThrees', name:'三條 3', en:'THREE THREES', multiplier:33},
  {id:'three', name:'三條', en:'THREE OF A KIND', multiplier:3},
  {id:'twoPair', name:'兩對', en:'TWO PAIRS', multiplier:2},
  {id:'highPair', name:'大一對', en:'JACKS OR BETTER', multiplier:1}
];
function evaluate(hand) {
  if (hand.length!==5 || new Set(hand).size!==5 || hand.some(c=>!Number.isInteger(c)||c<0||c>51)) throw new Error('Invalid hand');
  const ranks=hand.map(c=>c%13+2).sort((a,b)=>a-b);
  const counts=new Map(); ranks.forEach(r=>counts.set(r,(counts.get(r)||0)+1));
  const groups=[...counts.values()].sort((a,b)=>b-a);
  const flush=hand.every(c=>Math.floor(c/13)===Math.floor(hand[0]/13));
  const straight=counts.size===5 && (ranks[4]-ranks[0]===4 || ranks.join(',')==='2,3,4,5,14');
  let id=null;
  if(flush&&straight&&ranks[0]===10) id='royal';
  else if(flush&&straight) id='straightFlush';
  else if(groups[0]===4) id='four';
  else if(groups[0]===3&&groups[1]===2) id='fullHouse';
  else if(flush) id='flush';
  else if(straight) id='straight';
  else if(groups[0]===3) id=counts.get(3)===3?'threeThrees':'three';
  else if(groups[0]===2&&groups[1]===2) id='twoPair';
  else if([...counts].some(([r,n])=>r>=11&&n===2)) id='highPair';
  return PAYTABLE.find(p=>p.id===id)||{id:'none',name:'未中獎',en:'NO WIN',multiplier:0};
}
function randomInt(n) {
  const a=new Uint32Array(1); const ceiling=Math.floor(4294967296/n)*n;
  do { crypto.getRandomValues(a); } while(a[0]>=ceiling);
  return a[0]%n;
}
function shuffledDeck() {
  const deck=Array.from({length:52},(_,i)=>i);
  for(let i=51;i>0;i--){const j=randomInt(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}
  return deck;
}
function freshState() {return {version:1,credits:500,bet:10,phase:'ready',hand:[],deck:[],held:[false,false,false,false,false],win:0,result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null,lastDaily:''};}
// Royal flush (1000x) and five doubles (32x) must remain safe integers.
const MAX_BET=Math.floor(Number.MAX_SAFE_INTEGER/32001);
function nextBet(s,requested=s.bet){return Math.min(requested,s.credits,MAX_BET);}
function adjustBet(s,current,delta){
  const floor=Math.min(10,s.bet,s.credits);
  return Math.min(s.credits,MAX_BET,Math.max(floor,current+delta));
}
function taiwanDate(now=Date.now()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));}
function claimDaily(s,now=Date.now()){const today=taiwanDate(now);return s.phase==='ready'&&s.lastDaily!==today?{...s,credits:s.credits+150,lastDaily:today}:s;}
function normalizeState(s){return s?{...freshState(),...s,hand:s.hand||[],deck:s.deck||[],held:s.held||[false,false,false,false,false]}:null;}
function deal(s,deck=shuffledDeck(),requested=s.bet) {
  if(s.phase!=='ready'||s.credits<=0) return s;
  if(!Number.isSafeInteger(requested)||requested<=0||requested>MAX_BET)throw new Error('Invalid bet');
  const bet=nextBet(s,requested);
  if(deck.length!==52||new Set(deck).size!==52||deck.some(c=>!Number.isInteger(c)||c<0||c>51)) throw new Error('Invalid deck');
  return {...s,bet,credits:s.credits-bet,hand:deck.slice(0,5),deck:deck.slice(5),held:[true,true,true,true,true],phase:'holding',win:0,result:null,doubles:0,doubleCard:null,doubleOutcome:null};
}
function toggleHold(s,i) {if(s.phase!=='holding'||!Number.isInteger(i)||i<0||i>4)return s;return {...s,held:s.held.map((v,k)=>k===i?!v:v)};}
function draw(s) {
  if(s.phase!=='holding') return s;
  const deck=[...s.deck];const hand=s.hand.map((c,i)=>s.held[i]?c:deck.shift());const result=evaluate(hand);const win=s.bet*result.multiplier;
  return {...s,hand,deck,win,result,phase:win?'win':'ready',rounds:s.rounds+1};
}
function collect(s) {return ['win','guess'].includes(s.phase)?{...s,credits:s.credits+s.win,win:0,phase:'ready'}:s;}
function startDouble(s) {return s.phase==='win'&&s.doubles<5?{...s,phase:'guess',doubleCard:null,doubleOutcome:null}:s;}
function guess(s,choice,card) {
  if(!['win','guess'].includes(s.phase)||s.doubles>=5||!['big','small'].includes(choice))return s;
  if(card===undefined){const pool=Array.from({length:52},(_,i)=>i).filter(c=>c%13+2!==7);card=pool[randomInt(pool.length)];}
  if(!Number.isInteger(card)||card<0||card>51||card%13+2===7)throw new Error('Invalid double card');
  const rank=card%13+2;const actual=rank>=8&&rank<=13?'big':'small';const success=choice===actual;
  return {...s,win:success?s.win*2:0,phase:success?'win':'ready',doubles:s.doubles+1,doubleCard:card,doubleOutcome:success};
}
function validSaved(s) {
  if(!s||s.version!==1||!['ready','holding','win','guess'].includes(s.phase))return false;
  if(!['credits','win','rounds','doubles'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)||s.doubles>5||!Number.isSafeInteger(s.bet)||s.bet<=0||s.bet>MAX_BET)return false;
  if(!Array.isArray(s.hand)||![0,5].includes(s.hand.length)||!Array.isArray(s.deck)||!Array.isArray(s.held)||s.held.length!==5||s.held.some(v=>typeof v!=='boolean'))return false;
  const cards=[...s.hand,...s.deck];if(cards.some(c=>!Number.isInteger(c)||c<0||c>51)||new Set(cards).size!==cards.length)return false;
  if(s.phase!=='ready'&&s.hand.length!==5)return false;
  if(s.phase==='holding'&&(s.deck.length!==47||s.win!==0))return false;
  if(['win','guess'].includes(s.phase)&&s.win<=0)return false;
  return true;
}


class GameError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new GameError(code,message);};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const actions=new Set(['init','deal','draw','collect','double','guess','daily']);
function validateCommand(c){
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
function publicState(record){
  const s=normalizeState(record.game),result=s.result;
  // Explicit allow-list: future private fields cannot leak through object spread.
  return {version:2,credits:s.credits,bet:s.bet,phase:s.phase,hand:s.hand,held:s.held,win:s.win,result,
    rounds:s.rounds,doubles:s.doubles,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome,lastDaily:s.lastDaily,
    revision:record.revision,updatedAt:record.updatedAt,receipts:record.acks||{},migrated:!!record.migration};
}
function initializeRecord(legacy,now){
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
function planAction(record,command,env){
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
function applyCommand(store,uid,command,env){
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

function googleAvatar(value){
  return typeof value==='string' && value.length<=2048 && /^https:\/\/[a-z0-9.-]+\.(googleusercontent|ggpht)\.com\//i.test(value) ? value : '';
}
function leaderboardEntry(user,state){
  const name=String(user.displayName||'').trim().slice(0,40);
  return {name:name&&!name.includes('@')?name:'玩家',photoURL:googleAvatar(user.photoURL),credits:state.credits,revision:state.revision};
}
function rankLeaderboard(entries){
  let rank=0;
  return Object.entries(entries||{}).filter(([,v])=>v&&Number.isSafeInteger(v.credits)&&v.credits>=0)
    .map(([uid,v])=>({uid,...v})).sort((a,b)=>b.credits-a.credits||(a.uid<b.uid?1:a.uid>b.uid?-1:0))
    .slice(0,100).map((v,i,rows)=>{if(i===0||v.credits!==rows[i-1].credits)rank=i+1;return {...v,rank};});
}
function setupLeaderboard({document,onVisibility=()=>{}}){
  const $=id=>document.getElementById(id),dialog=$('leaderboardDialog');let uid=null,developer=false,presence=null;const indicators=new Map();
  function paintPresence(){for(const [id,node] of indicators){const sessions=presence?.[id],online=sessions===undefined?null:Object.values(sessions).some(v=>v?.online===true);node.textContent=online===null?'◌ 狀態同步中':online?'● 在線':'○ 離線';node.className='leaderboard-presence'+(online?' is-online':'');}}
  $('leaderboardButton').onclick=()=>{dialog.showModal();onVisibility(true);};
  $('closeLeaderboard').onclick=()=>dialog.close();dialog.addEventListener('close',()=>onVisibility(false));
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  return {
    get open(){return dialog.open;},
    session(user){uid=user?.uid||null;developer=user?.developer===true;presence=null;indicators.clear();$('leaderboardBody').replaceChildren();$('leaderboardStatus').textContent=uid?'排行榜載入中…':'登入 Google 帳號後即可查看排行榜。';},
    presence(next){presence=developer?next:null;paintPresence();},
    update(entries,error=''){
      if(error){$('leaderboardStatus').textContent=error;return;}
      const rows=rankLeaderboard(entries);indicators.clear();$('leaderboardBody').replaceChildren();
      for(const entry of rows){
        const tr=document.createElement('tr');if(entry.uid===uid)tr.className='is-me';
        const rank=document.createElement('td');rank.textContent=entry.rank;
        const player=document.createElement('td'),identity=document.createElement('div');identity.className='leaderboard-player';
        const avatar=googleAvatar(entry.photoURL);if(avatar){const img=document.createElement('img');img.src=avatar;img.alt='';img.width=28;img.height=28;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();identity.append(img);}
        const name=document.createElement('span');name.textContent=String(entry.name||'玩家')+(entry.uid===uid?'（你）':'');const details=document.createElement('div');details.append(name);if(developer){const indicator=document.createElement('small');indicator.title='僅開發者可見；背景分頁仍算在線，斷線判定可能稍有延遲。';details.append(indicator);indicators.set(entry.uid,indicator);}identity.append(details);player.append(identity);
        const credits=document.createElement('td');credits.textContent=entry.credits.toLocaleString('en-US');tr.append(rank,player,credits);$('leaderboardBody').append(tr);
      }
      paintPresence();
      $('leaderboardStatus').textContent=rows.length?`前 ${rows.length} 位玩家 · 同分並列，後續名次跳號 · 0 分也列入排名`:'目前還沒有玩家紀錄。';
    }
  };
}

// Compare RTDB values structurally: null/empty nodes disappear, object order
// carries no meaning, and array children may be returned as numeric keys.
function sameProjection(a,b){
  const normalize=value=>{
    if(value===null||value===undefined)return null;
    if(typeof value!=='object')return value;
    const entries=Object.keys(value).sort().map(k=>[k,normalize(value[k])]).filter(([,v])=>v!==null);
    return entries.length?Object.fromEntries(entries):null;
  };
  return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}

// Per-player CAS prevents a delayed older hand from replacing a newer score.
// Only a projection is written here; account balance remains authoritative.
function publishLeaderboard(store,user,state){
  const entry=leaderboardEntry(user,state);
  if(!Number.isSafeInteger(entry.credits)||entry.credits<0||!Number.isSafeInteger(entry.revision))throw new Error('Invalid ranking state');
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(user.uid),old=snapshot.value;
    if(old&&old.revision>entry.revision)return false;
    if(old&&sameProjection(old,entry))return true;
    if(!snapshot.etag)throw new Error('Ranking ETag unavailable');
    if(store.compareAndSet(user.uid,snapshot.etag,entry))return true;
  }
  throw new Error('Ranking update conflict');
}


const MONITOR_HISTORY_LIMIT=32;
const monitorSource=record=>record.migration?.unverified?'legacy-unverified':'server-authoritative';
function monitorResult(state,at){
  return state.result?{id:String(state.result.id),name:String(state.result.name),multiplier:state.result.multiplier,at,round:state.rounds}:null;
}
function ensureMonitor(record,now,initial=null){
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
function auditAction(before,after,command,now){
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
function monitorProjection(record,user){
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
function auditProjection(record){
  const audit=record.monitor.audit,events={};
  for(let i=0;i<MONITOR_HISTORY_LIMIT;i++){
    const event=audit.events?.['slot'+i];if(!event)continue;
    const {revision,requestId,at,action,round,beforeCredits,afterCredits,deltaCredits,beforeWin,afterWin,bet,phaseBefore,phaseAfter,resultId,resultName,source}=event;
    events['slot'+i]={revision,requestId,at,action,round,beforeCredits,afterCredits,deltaCredits,beforeWin,afterWin,bet,phaseBefore,phaseAfter,resultId,resultName,source};
  }
  return {schemaVersion:1,headRevision:audit.headRevision,oldestRevision:audit.oldestRevision,events};
}
function publishMonitorValue(store,uid,value,revisionField){
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid),old=snapshot.value;
    if(old&&old[revisionField]>value[revisionField])return false;
    if(old&&sameProjection(old,value))return true;
    if(!snapshot.etag)throw new Error('Monitor ETag unavailable');
    if(store.compareAndSet(uid,snapshot.etag,value))return true;
  }
  throw new Error('Monitor projection conflict');
}
function publishMonitor(stores,user,record){
  // Publish history first: a displayed summary never promises a history revision
  // that this attempt has not published. Delayed requests cannot rewind either.
  publishMonitorValue(stores.audit,user.uid,auditProjection(record),'headRevision');
  publishMonitorValue(stores.players,user.uid,monitorProjection(record,user),'revision');
}

const DATABASE_URL='https://golden-5pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_API_KEY='AIzaSyAkAjElxz3xvDRbOy4zvBliHIwkm_dm3uc';
const PROJECT_ID='golden-5pk-vincenttuan';
let drawSecret;
const DAILY_QUOTA_PAUSE_MS=300000;
const DAILY_QUOTA_PROPERTY='URLFETCH_DAILY_BLOCKED_UNTIL';
let requestQuotaUntil=null;
let requestUsage=null;
function reportRequestUsage(context){
  const unavailable={schemaVersion:1,status:'unavailable'};
  if(!context?.events.length)return unavailable;
  try{
    if(typeof ArcadeUsage==='undefined')return unavailable;
    const value=ArcadeUsage.recordUsage({gameId:'golden-poker-5pk',googleSubject:context.googleSubject,events:context.events,quotaExhausted:context.quotaExhausted===true});
    // Anonymous attempts belong only to owner aggregates, never a player notice.
    if(!context.googleSubject)return unavailable;
    if(value?.schemaVersion!==1||value.status!=='ok'||value.windowMs!==86400000||value.limit!==1000||!Number.isInteger(value.count)||value.count<0||value.count>1000||value.warning!==(value.count===1000)||value.isLowerBound!==(value.count===1000)||!Number.isSafeInteger(value.asOf))return unavailable;
    if(![value.nextExpiryAt,value.warningClearsAt].every(v=>v===null||Number.isSafeInteger(v)))return unavailable;
    const {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt}=value;
    return {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt};
  }catch{return unavailable;}
}
function isDailyUrlFetchError(error){
  const message=String(error?.message||error);
  if(/in a short time|short[- ]time|短時間/i.test(message))return false;
  return /Service invoked too many times(?: for one day)?:\s*(?:urlfetch|url fetch)\b/i.test(message)
    || /單日叫用下列服務的次數過多[：:]\s*urlfetch\b/i.test(message);
}
function quotaFailure(until){
  const failure=new GameError('resource-exhausted','Google 每日服務額度暫時用完，請稍後再確認原操作；重新整理或重複點擊不會加快恢復。');
  failure.reason='google-urlfetch-daily';failure.scope='owner';failure.retryAfterMs=Math.max(1000,Math.min(DAILY_QUOTA_PAUSE_MS,until-Date.now()));return failure;
}
function quotaFetch(url,options){
  // This is an observed-error circuit, not a guessed per-project daily budget.
  // All games executing as one owner share Google's daily quota.
  if(requestQuotaUntil===null){const stored=Number(PropertiesService.getScriptProperties().getProperty(DAILY_QUOTA_PROPERTY));requestQuotaUntil=Number.isFinite(stored)?stored:0;}
  if(requestQuotaUntil>Date.now())throw quotaFailure(requestQuotaUntil);
  try{
    if(requestUsage){const at=Date.now(),last=requestUsage.events[requestUsage.events.length-1];if(last?.at===at)last.count++;else requestUsage.events.push({at,count:1});}
    return UrlFetchApp.fetch(url,options);
  }catch(error){
    if(!isDailyUrlFetchError(error))throw error;
    if(requestUsage)requestUsage.quotaExhausted=true;
    requestQuotaUntil=Date.now()+DAILY_QUOTA_PAUSE_MS;
    try{PropertiesService.getScriptProperties().setProperty(DAILY_QUOTA_PROPERTY,String(requestQuotaUntil));}catch{/* The current request and browser still stop; never mask the known quota error. */}
    throw quotaFailure(requestQuotaUntil);
  }
}
function safeGameError(error){
  return {code:error instanceof GameError?error.code:'unavailable',message:error instanceof GameError?error.message:'連線暫時異常，請重試原操作。',
    ...(error instanceof GameError&&error.reason==='google-urlfetch-daily'?{reason:error.reason,scope:error.scope,retryAfterMs:error.retryAfterMs}:{})};
}
function jsonResponse(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function databaseRequest(path,method='get',value,etag,query=''){
  const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
  // Firebase does not allow ETag and shallow reads together. Enumeration never
  // writes; each individual account still obtains its own ETag before any CAS.
  if(query!=='?shallow=true')headers['X-Firebase-ETag']='true';
  if(etag!==undefined)headers['if-match']=etag;
  const response=quotaFetch(DATABASE_URL+path+'.json'+query,{method,headers,contentType:'application/json',muteHttpExceptions:true,...(value===undefined?{}:{payload:JSON.stringify(value)})});
  const code=response.getResponseCode();
  if(code===412)return {conflict:true};
  if(code!==200)throw new GameError('unavailable','雲端暫時忙碌，請重試同一操作。');
  const h=response.getAllHeaders(),key=Object.keys(h).find(k=>k.toLowerCase()==='etag');
  return {value:JSON.parse(response.getContentText()),etag:key?h[key]:undefined};
}
function verifyPlayer(idToken){
  if(typeof idToken!=='string'||idToken.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken))throw new GameError('unauthenticated','請重新登入 Google。');
  // Untrusted claims may only reject an obviously invalid token. A successful
  // identity lookup and exact UID match remain mandatory for every operation.
  let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split('.')[1])).getDataAsString());}catch{throw new GameError('unauthenticated','登入格式不正確。');}
  if(!claims||typeof claims!=='object'||Array.isArray(claims)||claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||typeof claims.sub!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub)||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確或已過期。');
  const response=quotaFetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+FIREBASE_API_KEY,{method:'post',contentType:'application/json',payload:JSON.stringify({idToken}),muteHttpExceptions:true});
  if(response.getResponseCode()===429||response.getResponseCode()>=500)throw new GameError('unavailable','登入驗證服務暫時忙碌，請稍後確認原操作。');
  if(response.getResponseCode()!==200)throw new GameError('unauthenticated','Google 登入已失效，請重新登入。');
  const user=JSON.parse(response.getContentText()).users?.[0];
  if(!user||user.disabled||!user.emailVerified||!user.providerUserInfo?.some(p=>p.providerId==='google.com')||!/^[A-Za-z0-9_-]{1,128}$/.test(user.localId))throw new GameError('unauthenticated','請使用已驗證的 Google 帳號。');
  if(claims.sub!==user.localId)throw new GameError('unauthenticated','登入來源不正確。');
  const google=user.providerUserInfo.find(p=>p.providerId==='google.com');
  return {uid:user.localId,displayName:user.displayName,photoURL:user.photoUrl,googleSubject:typeof google.rawId==='string'&&google.rawId?google.rawId:null};
}
function serverRandomSource(){
  const secret=drawSecret||(drawSecret=PropertiesService.getScriptProperties().getProperty('DRAW_SECRET'));
  if(!secret)throw new GameError('unavailable','後端尚未初始化。');
  return createRandomSource(secret);
}
function createRandomSource(secret){
  // A fresh, private HMAC stream per operation. Consume all eight uint32 words
  // in each digest; rejection sampling preserves an unbiased Fisher-Yates draw.
  const seed=Utilities.getUuid()+':'+Utilities.getUuid();let counter=0,words=[];
  return max=>{
    if(!Number.isInteger(max)||max<1||max>4294967296)throw new Error('Invalid random range');
    const limit=Math.floor(4294967296/max)*max;let value;
    do{
      if(!words.length){const bytes=Utilities.computeHmacSha256Signature(seed+':'+counter++,secret);for(let offset=0;offset<32;offset+=4)words.push(bytes.slice(offset,offset+4).reduce((n,b)=>n*256+((b+256)%256),0));}
      value=words.pop();
    }while(value>=limit);
    return value%max;
  };
}
function serverRandom(max){return serverRandomSource()(max);}
function serverDeck(){const random=serverRandomSource(),d=Array.from({length:52},(_,i)=>i);for(let i=51;i>0;i--){const j=random(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}
function projectionStore(path){
  // Cache only derived projections plus their exact ETags. Never cache auth,
  // authoritative accounts, receipts, private hands/decks or a successful debit.
  if(!['/leaderboard','/auditEvents','/monitorPlayers'].includes(path))throw new Error('Not a projection path');
  let cache;const forceRead=new Set();try{cache=typeof CacheService==='undefined'?null:CacheService.getScriptCache();}catch{}
  const key=id=>'projection-v1:'+path+'/'+id;
  const drop=id=>{try{cache?.remove(key(id));}catch{}};
  const remember=(id,snapshot)=>{try{if(!snapshot.etag)return;const text=JSON.stringify({...snapshot,expiresAt:Date.now()+60000});if(text.length<=30000)cache?.put(key(id),text,60);}catch{}};
  return {
    read:id=>{if(!forceRead.has(id))try{const saved=JSON.parse(cache?.get(key(id))||'null');if(saved&&Number.isFinite(saved.expiresAt)&&saved.expiresAt>Date.now()&&saved.expiresAt<=Date.now()+60000&&typeof saved.etag==='string'&&saved.etag&&saved.value&&typeof saved.value==='object')return saved;}catch{}
      const snapshot=databaseRequest(path+'/'+id);remember(id,snapshot);return snapshot;},
    compareAndSet:(id,etag,value)=>{
      if(!etag)throw new GameError('unavailable','無法確認投影版本。');
      try{const result=databaseRequest(path+'/'+id,'put',value,etag);if(result.conflict){forceRead.add(id);drop(id);return false;}
        drop(id);remember(id,{value:result.value,etag:result.etag});return true;
      }catch(error){drop(id);throw error;}
    }
  };
}
function doPost(event){
  requestQuotaUntil=null;
  requestUsage={googleSubject:null,events:[],quotaExhausted:false};let result,usage;
  try{
    const body=event?.postData?.contents||'';
    if(body.length>12000)throw new GameError('invalid-argument','請求過大。');
    let payload;try{payload=JSON.parse(body);}catch{throw new GameError('invalid-argument','請求格式錯誤。');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>!['idToken','command'].includes(k)))throw new GameError('invalid-argument','請求格式錯誤。');
    const command=validateCommand(payload.command);
    if(PropertiesService.getScriptProperties().getProperty('GAME_ENABLED')!=='true')throw new GameError('maintenance','安全升級中，請稍後再試。');
    const player=verifyPlayer(payload.idToken),uid=player.uid;
    requestUsage.googleSubject=player.googleSubject;
    const store={read:id=>databaseRequest('/accounts/'+id),legacy:id=>databaseRequest('/players/'+id).value,
      compareAndSet:(id,etag,value)=>{if(!etag)throw new GameError('unavailable','無法確認存檔版本。');return !databaseRequest('/accounts/'+id,'put',value,etag).conflict;}};
    let deck,card,committed;
    const env={now:Date.now(),onRecord:record=>{committed=record;},deck:()=>deck||(deck=serverDeck()),card:()=>{if(card===undefined){const pool=Array.from({length:52},(_,i)=>i).filter(c=>c%13+2!==7);card=pool[serverRandom(pool.length)];}return card;}};
    const state=applyCommand(store,uid,command,env);
    // The private account commits first, so realtime game acknowledgement does
    // not wait for the ranking projection. A projection failure never rolls back a hand.
    try{publishLeaderboard(projectionStore('/leaderboard'),player,state);}catch(e){console.warn('Ranking projection deferred; next action or login repairs it.');}
    try{publishMonitor(monitorStores(),player,committed);}catch(e){console.warn('Monitor projection deferred; canonical audit is retained for repair.');}
    result={ok:true,state,...(requestQuotaUntil>Date.now()?{quota:safeGameError(quotaFailure(requestQuotaUntil))}:{})};
  }catch(error){result={ok:false,error:safeGameError(error)};}
  finally{
    // Capture once after every network attempt. Meter failure cannot replace a
    // committed result or the original error; diagnostics never enter this path.
    const context=requestUsage;requestUsage=null;usage=reportRequestUsage(context);
  }
  return jsonResponse({...result,usage});
}
function doGet(){return jsonResponse({service:'golden-5pk-secure-game',version:2,quotaVersion:1,usageVersion:1,quotaMonitorVersion:1});}
function monitorStores(){
  return {players:projectionStore('/monitorPlayers'),audit:projectionStore('/auditEvents')};
}
// Editor-only maintenance entry; never exposed through doPost's action allow-list.
// The one-time key enumeration avoids downloading everyone's private account.
function initializeMonitorSnapshots(){
  const props=PropertiesService.getScriptProperties(),cursor=props.getProperty('MONITOR_BACKFILL_CURSOR')||'';
  const keys=Object.keys(databaseRequest('/accounts','get',undefined,undefined,'?shallow=true').value||{}).sort().filter(uid=>uid>cursor);
  let initialized=0;
  for(const uid of keys.slice(0,20)){
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw new Error('Invalid stored account key');
    let record;
    for(let attempt=0;attempt<3;attempt++){
      const snapshot=databaseRequest('/accounts/'+uid);
      if(!snapshot.value)break;
      if(!snapshot.etag)throw new Error('Account ETag unavailable');
      if(snapshot.value.schema!==2||!validSaved(normalizeState(snapshot.value.game)))throw new Error('Invalid existing account; manual review required');
      const next=ensureMonitor(snapshot.value,Date.now());
      if(next===snapshot.value||!databaseRequest('/accounts/'+uid,'put',next,snapshot.etag).conflict){record=next;break;}
    }
    if(!record)throw new Error('Monitor initialization incomplete; rerun to retry safely');
    const identity=databaseRequest('/leaderboard/'+uid).value||{};
    publishMonitor(monitorStores(),{uid,displayName:identity.name,photoURL:identity.photoURL},record);
    props.setProperty('MONITOR_BACKFILL_CURSOR',uid);initialized++;
  }
  const complete=keys.length<=20;
  if(complete){
    for(let attempt=0;attempt<3;attempt++){
      const status=databaseRequest('/serviceStatus');
      if(!status.etag)throw new Error('Service status ETag unavailable');
      const next={...status.value,monitorEnabled:true,monitorSchemaVersion:1,monitorCapabilities:{grants:false,moderation:false,transfers:false},monitorHistoryLimit:MONITOR_HISTORY_LIMIT};
      if(!databaseRequest('/serviceStatus','put',next,status.etag).conflict){props.setProperty('MONITOR_BACKFILL_CURSOR','');console.log(JSON.stringify({monitorInitialized:initialized,complete:true,historyLimit:MONITOR_HISTORY_LIMIT,gameEnabled:next.gameEnabled}));return;}
    }
    throw new Error('Service status update conflict; rerun safely');
  }
  console.log(JSON.stringify({monitorInitialized:initialized,complete:false,historyLimit:MONITOR_HISTORY_LIMIT}));
}
function setupBackend(){
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('DRAW_SECRET'))p.setProperty('DRAW_SECRET',Utilities.getUuid()+Utilities.getUuid());
  databaseRequest('/serviceStatus');console.log('後端初始化完成。');
}
function enableBackend(){
  // Editor execution returns a /dev URL from getService().getUrl(). Only use
  // the explicitly configured, published /exec endpoint.
  const apiUrl=databaseRequest('/serviceStatus').value?.apiUrl;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(apiUrl||''))throw new Error('請先設定正式 /exec 後端網址。');
  setupBackend();PropertiesService.getScriptProperties().setProperty('GAME_ENABLED','true');
  const status=databaseRequest('/serviceStatus');
  if(!status.etag||databaseRequest('/serviceStatus','put',{...status.value,gameEnabled:true,version:2,apiUrl},status.etag).conflict)throw new Error('Service status update conflict');
  console.log('安全遊戲已啟用。');
}
// Coordinated synthetic run: execute only after the preceding 600 succeeds.
const USAGE_DIAGNOSTIC_RUN_ID='usage-integration-20261218-1750-v1';
function verifyUsageShared300(){return verifyUsageLibraryRuntime(USAGE_DIAGNOSTIC_RUN_ID,300);}
function verifyUsageLibraryRuntime(runId,count){
  // Editor-only. The coordinator supplies a shared synthetic run ID and delta;
  // running this without that input must do nothing, never invent a player ID.
  if(typeof runId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(runId)||!Number.isInteger(count)||count<1||count>10000)throw new Error('Coordinated diagnostic run ID and count are required');
  if(typeof ArcadeUsage==='undefined')throw new Error('Pinned ArcadeUsage library is not configured');
  const usage=ArcadeUsage.recordDiagnosticUsage({gameId:'golden-poker-5pk',runId,events:[{at:Date.now(),count}]});
  if(usage?.schemaVersion!==1||usage.status!=='ok')throw new Error('Usage diagnostic unavailable; do not retry automatically');
  const result={verified:true,urlFetchCalls:0,syntheticOnly:true,playerDataModified:false,usage};
  console.log(JSON.stringify(result));return result;
}
const QUOTA_MONITOR_DIAGNOSTIC_RUN_ID='quota-monitor-20261218-1822-v3';
// Execute once only in the coordinated window after Mary's 600 succeeds.
function verifyQuotaMonitorShared300(){return verifyQuotaMonitorRuntime(QUOTA_MONITOR_DIAGNOSTIC_RUN_ID,300);}
function verifyQuotaMonitorRuntime(runId,count){
  // Editor-only, separate diagnostic namespace. No default run ID or retries.
  if(typeof runId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(runId)||!Number.isInteger(count)||count<1||count>10000)throw new Error('Coordinated diagnostic run ID and count are required');
  if(typeof ArcadeUsage==='undefined')throw new Error('Pinned ArcadeUsage library is not configured');
  const summary=ArcadeUsage.recordDiagnosticQuota({runId,gameId:'golden-poker-5pk',events:[{at:Date.now(),count}]});
  const own=summary?.games?.find(game=>game.gameId==='golden-poker-5pk');
  if(summary?.schemaVersion!==1||!['ok','partial'].includes(summary.status)||!Number.isSafeInteger(summary.recordedTotal)||summary.recordedTotal<count||own?.status!=='ok'||own.recorded!==count)throw new Error('Quota diagnostic unavailable or run reused; do not retry automatically');
  const result={verified:true,urlFetchCalls:0,syntheticOnly:true,playerDataModified:false,summary};
  console.log(JSON.stringify(result));return result;
}
function verifyQuotaPureRuntime(){
  // Editor-only, synthetic values. No URL Fetch, Properties, Cache or DB access.
  const check=(value,label)=>{if(!value)throw new Error('Pure runtime check failed: '+label);};
  check(sameProjection({b:[],a:{z:1,empty:null}},{a:{z:1}}),'RTDB normalization');
  check(!sameProjection({credits:500},{credits:501}),'different balances');
  for(const message of ['Service invoked too many times for one day: urlfetch.','Service invoked too many times: urlfetch.','單日叫用下列服務的次數過多：urlfetch。'])check(isDailyUrlFetchError(message),'daily classification');
  for(const message of ['Service invoked too many times in a short time: urlfetch.','短時間內叫用下列服務的次數過多：urlfetch。','Service invoked too many times: properties.'])check(!isDailyUrlFetchError(message),'non-daily classification');
  const notice=safeGameError(quotaFailure(Date.now()+300000));
  check(notice.code==='resource-exhausted'&&notice.reason==='google-urlfetch-daily'&&notice.scope==='owner'&&notice.retryAfterMs>0&&notice.retryAfterMs<=300000,'typed quota');
  const random=createRandomSource('synthetic-runtime-secret'),deck=Array.from({length:52},(_,i)=>i);
  for(let i=51;i>0;i--){const j=random(i+1);check(j>=0&&j<=i&&Number.isInteger(j),'HMAC range');[deck[i],deck[j]]=[deck[j],deck[i]];}
  check(new Set(deck).size===52,'shuffle uniqueness');
  const now=Date.now(),record=initializeRecord(null,now),command={action:'deal',payload:{},revision:0,requestId:'r-'+Utilities.getUuid()};
  const next=planAction(record,command,{now,deck:()=>deck}).record;
  check(next.game.credits===490&&next.public.deck===undefined&&planAction(next,command,{now}).duplicate,'synthetic debit and replay');
  const result={verified:true,syntheticOnly:true,urlFetchCalls:0,propertiesCalls:0,cacheCalls:0,realPlayersModified:false};
  console.log(JSON.stringify(result));return result;
}
function verifyQuotaIsolatedCas(){
  // Editor-only, run once in the coordinator's deployment window. Stop on any
  // failure, including cleanup; never touch player paths or retry automatically.
  requestQuotaUntil=null;
  const path='/backendChecks/quota-'+Utilities.getUuid();let completedSteps=0;
  try{
    const first=databaseRequest(path);completedSteps++;
    if(first.value!==null||!first.etag)throw new Error('Isolated fixture path is not empty');
    const value={schemaVersion:1,revision:1,credits:500,empty:null,flags:[],details:{}};
    const written=databaseRequest(path,'put',value,first.etag);completedSteps++;
    if(written.conflict)throw new Error('Isolated fixture CAS failed');
    const stale=databaseRequest(path,'put',{...value,revision:0},first.etag);completedSteps++;
    if(!stale.conflict)throw new Error('Isolated stale CAS was accepted');
    const stored=databaseRequest(path);completedSteps++;
    if(!stored.etag||!sameProjection(stored.value,value))throw new Error('Isolated normalized record mismatch');
    const cleaned=databaseRequest(path,'put',null,stored.etag);completedSteps++;
    if(cleaned.conflict||cleaned.value!==null)throw new Error('Isolated fixture cleanup failed');
    const result={verified:true,urlFetchCalls:5,propertiesReads:1,path,cleaned:true,realPlayersModified:false};
    console.log(JSON.stringify(result));return result;
  }catch(error){
    console.log(JSON.stringify({verified:false,path,completedSteps,automaticRetry:false,cleanupMayBeNeeded:completedSteps>=1,code:error instanceof GameError?error.code:'verification-failed'}));
    throw error;
  }
}
function verifyBackendRuntime(){
  setupBackend();
  const path='/backendChecks/'+Utilities.getUuid(),now=Date.now();
  const snapshot=databaseRequest(path);
  const record=initializeRecord(null,now),requestId='r-'+Utilities.getUuid();
  if(record.game.credits!==500)throw new Error('Initial grant failed');
  const daily=planAction(record,{action:'daily',payload:{},revision:0,requestId:'r-'+Utilities.getUuid()},{now}).record;
  if(daily.game.credits!==650)throw new Error('Daily grant failed');
  const command={action:'deal',payload:{},revision:0,requestId};
  const next=planAction(record,command,{now,deck:serverDeck,card:()=>0}).record;
  if(!snapshot.etag||databaseRequest(path,'put',next,snapshot.etag).conflict)throw new Error('Initial CAS failed');
  if(!databaseRequest(path,'put',record,snapshot.etag).conflict)throw new Error('Stale CAS was accepted');
  const stored=databaseRequest(path).value;
  if(stored.game.credits!==490||stored.public.deck!==undefined||!planAction(stored,command,{now}).duplicate)throw new Error('Stored record mismatch');
  const capped=planAction({...record,game:{...record.game,credits:25,bet:40}},{...command,payload:{bet:40}},{now,deck:serverDeck}).record;
  if(capped.game.bet!==25||capped.game.credits!==0||capped.public.bet!==25)throw new Error('Stake cap failed');
  const won={...next,game:{...next.game,phase:'win',win:20}};
  const guessed=planAction(won,{action:'guess',payload:{choice:'big'},revision:1,requestId:'r-'+Utilities.getUuid()},{now:now+1000,card:()=>6}).record;
  if(guessed.game.win!==40||guessed.game.doubles!==1)throw new Error('Direct guess failed');
  const royal=draw({...next.game,hand:[8,9,10,11,12],held:Array(5).fill(true),bet:10});
  if(royal.win!==10000||royal.result.multiplier!==1000)throw new Error('Royal payout failed');
  const multipliers=PAYTABLE.map(p=>p.multiplier);
  if(JSON.stringify(multipliers)!=='[1000,100,40,10,7,5,33,3,2,1]')throw new Error('Payout table mismatch');
  const threes=draw({...next.game,hand:[1,14,27,6,24],held:Array(5).fill(true),bet:10});
  if(threes.win!==330||threes.result.id!=='threeThrees')throw new Error('Three threes payout failed');
  const rankPath=path+'-ranking',rankStore={read:()=>databaseRequest(rankPath),compareAndSet:(_id,etag,value)=>!databaseRequest(rankPath,'put',value,etag).conflict};
  publishLeaderboard(rankStore,{uid:'runtime-check',displayName:'Runtime check'},{credits:330,revision:3});
  publishLeaderboard(rankStore,{uid:'runtime-check'},{credits:990,revision:1});
  if(databaseRequest(rankPath).value.credits!==330)throw new Error('Ranking stale protection failed');
  console.log(JSON.stringify({initialCredits:record.game.credits,dailyReward:daily.game.credits-record.game.credits,rankingVerified:true,verified:true,credits:stored.game.credits,hiddenDeck:true,staleWriteRejected:true,duplicateSafe:true,stakeCap:true,directGuess:true,royalWin:royal.win,threeThreesWin:threes.win,multipliers}));
  verifyMonitorRuntime();
  verifyTransferAccountingRuntime();
}
function verifyTransferAccountingRuntime(){
  // In-memory fixtures only; never reads or changes a real player's balance.
  const now=Date.now();let r=ensureMonitor(initializeRecord(null,now),now);
  for(const [action,delta] of [['transfer-in',200],['transfer-out',50]]){
    const n={...r,revision:r.revision+1,updatedAt:now,game:{...r.game,credits:r.game.credits+delta}};
    if(action==='transfer-out')n.game.credits=r.game.credits-delta;
    n.monitor=auditAction(r,n,{action,requestId:'runtime-transfer'},now);n.public=publicState(n);r=n;
  }
  r=planAction(r,{action:'daily',payload:{},revision:r.revision,requestId:'r-'+Utilities.getUuid()},{now:now+1000}).record;
  const s=monitorProjection(r,{uid:'runtime-check',displayName:'Runtime check'}).sources;
  if(r.game.credits!==800||s.transferIn!==200||s.transferOut!==50||s.daily!==150||s.gameNet!==0||s.unexplained!==0)throw new Error('Transfer accounting compatibility failed');
  console.log(JSON.stringify({transferAccountingCompatible:true,realPlayersModified:false}));
}
function markArcadeWalletCompatible(){
  // Editor-only: run after publishing the verified compatible deployment.
  verifyTransferAccountingRuntime();
  for(let attempt=0;attempt<3;attempt++){
    const status=databaseRequest('/serviceStatus');
    if(!status.etag)throw new Error('Service status ETag unavailable');
    if(!databaseRequest('/serviceStatus','put',{...status.value,arcadeWalletVersion:1},status.etag).conflict){console.log('arcadeWalletVersion=1; game settings preserved');return;}
  }
  throw new Error('Service status update conflict');
}
function verifyMonitorRuntime(){
  const now=Date.now(),path='/backendChecks/'+Utilities.getUuid()+'-monitor';
  const first=ensureMonitor(initializeRecord(null,now),now);
  const c={action:'daily',payload:{},revision:0,requestId:'r-'+Utilities.getUuid()},next=planAction(first,c,{now:now+300}).record;
  if(next.monitor.sources.daily!==150||next.monitor.audit.events.slot1.deltaCredits!==150||planAction(next,c,{now:now+600}).record!==next)throw new Error('Canonical audit check failed');
  const stores={},create=key=>({read:()=>databaseRequest(path+'/'+key),compareAndSet:(_id,etag,value)=>!databaseRequest(path+'/'+key,'put',value,etag).conflict});
  stores.audit=create('audit');stores.players=create('players');
  const player={uid:'runtime-check',displayName:'Monitor runtime check'};
  publishMonitor(stores,player,next);publishMonitor(stores,player,first);
  const summary=databaseRequest(path+'/players').value,audit=databaseRequest(path+'/audit').value;
  if(summary.credits!==650||summary.revision!==1||audit.headRevision!==1||summary.deck!==undefined||audit.events.slot1.deltaCredits!==150)throw new Error('Monitor projection check failed');
  console.log(JSON.stringify({monitorRuntimeVerified:true,staleProjectionRejected:true,canonicalAudit:true,privateDeckExcluded:true,historyLimit:MONITOR_HISTORY_LIMIT}));
}
