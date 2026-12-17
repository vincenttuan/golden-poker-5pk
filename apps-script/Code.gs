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
  next.public=publicState(next);return {record:next,duplicate:false};
}

// Account-local optimistic transaction; no ScriptLock and no all-player queries.
function applyCommand(store,uid,command,env){
  validateCommand(command);
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid);let record=snapshot.value;
    if(!record){
      if(command.action!=='init')fail('failed-precondition','請重新載入遊戲。');
      record=initializeRecord(store.legacy(uid),env.now);
    }else if(record.schema!==2)fail('data-loss','存檔版本不相容。');
    const planned=planAction(record,command,env);
    if(snapshot.value&&planned.duplicate)return planned.record.public;
    if(store.compareAndSet(uid,snapshot.etag,planned.record))return planned.record.public;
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

// Per-player CAS prevents a delayed older hand from replacing a newer score.
// Only a projection is written here; account balance remains authoritative.
function publishLeaderboard(store,user,state){
  const entry=leaderboardEntry(user,state);
  if(!Number.isSafeInteger(entry.credits)||entry.credits<0||!Number.isSafeInteger(entry.revision))throw new Error('Invalid ranking state');
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(user.uid),old=snapshot.value;
    if(old&&old.revision>entry.revision)return false;
    if(old&&JSON.stringify(old)===JSON.stringify(entry))return true;
    if(!snapshot.etag)throw new Error('Ranking ETag unavailable');
    if(store.compareAndSet(user.uid,snapshot.etag,entry))return true;
  }
  throw new Error('Ranking update conflict');
}

const DATABASE_URL='https://golden-5pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_API_KEY='AIzaSyAkAjElxz3xvDRbOy4zvBliHIwkm_dm3uc';
const PROJECT_ID='golden-5pk-vincenttuan';
let drawSecret;
function jsonResponse(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function databaseRequest(path,method='get',value,etag){
  const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken(),'X-Firebase-ETag':'true'};
  if(etag!==undefined)headers['if-match']=etag;
  const response=UrlFetchApp.fetch(DATABASE_URL+path+'.json',{method,headers,contentType:'application/json',muteHttpExceptions:true,...(value===undefined?{}:{payload:JSON.stringify(value)})});
  const code=response.getResponseCode();
  if(code===412)return {conflict:true};
  if(code!==200)throw new GameError('unavailable','雲端暫時忙碌，請重試同一操作。');
  const h=response.getAllHeaders(),key=Object.keys(h).find(k=>k.toLowerCase()==='etag');
  return {value:JSON.parse(response.getContentText()),etag:key?h[key]:undefined};
}
function verifyPlayer(idToken){
  if(typeof idToken!=='string'||idToken.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken))throw new GameError('unauthenticated','請重新登入 Google。');
  const response=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+FIREBASE_API_KEY,{method:'post',contentType:'application/json',payload:JSON.stringify({idToken}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new GameError('unauthenticated','Google 登入已失效，請重新登入。');
  const user=JSON.parse(response.getContentText()).users?.[0];
  if(!user||user.disabled||!user.emailVerified||!user.providerUserInfo?.some(p=>p.providerId==='google.com')||!/^[A-Za-z0-9_-]{1,128}$/.test(user.localId))throw new GameError('unauthenticated','請使用已驗證的 Google 帳號。');
  const claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split('.')[1])).getDataAsString());
  if(claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||claims.sub!==user.localId||claims.exp*1000<=Date.now()||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確。');
  return {uid:user.localId,displayName:user.displayName,photoURL:user.photoUrl};
}
function serverRandom(max){
  const secret=drawSecret||(drawSecret=PropertiesService.getScriptProperties().getProperty('DRAW_SECRET'));
  if(!secret)throw new GameError('unavailable','後端尚未初始化。');
  const limit=Math.floor(4294967296/max)*max;let value;
  do{const bytes=Utilities.computeHmacSha256Signature(Utilities.getUuid()+':'+Utilities.getUuid(),secret);value=bytes.slice(0,4).reduce((n,b)=>n*256+((b+256)%256),0);}while(value>=limit);
  return value%max;
}
function serverDeck(){const d=Array.from({length:52},(_,i)=>i);for(let i=51;i>0;i--){const j=serverRandom(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}
function doPost(event){
  try{
    const body=event?.postData?.contents||'';
    if(body.length>12000)throw new GameError('invalid-argument','請求過大。');
    let payload;try{payload=JSON.parse(body);}catch{throw new GameError('invalid-argument','請求格式錯誤。');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>!['idToken','command'].includes(k)))throw new GameError('invalid-argument','請求格式錯誤。');
    const command=validateCommand(payload.command);
    if(PropertiesService.getScriptProperties().getProperty('GAME_ENABLED')!=='true')throw new GameError('maintenance','安全升級中，請稍後再試。');
    const player=verifyPlayer(payload.idToken),uid=player.uid;
    const store={read:id=>databaseRequest('/accounts/'+id),legacy:id=>databaseRequest('/players/'+id).value,
      compareAndSet:(id,etag,value)=>{if(!etag)throw new GameError('unavailable','無法確認存檔版本。');return !databaseRequest('/accounts/'+id,'put',value,etag).conflict;}};
    let deck,card;
    const env={now:Date.now(),deck:()=>deck||(deck=serverDeck()),card:()=>{if(card===undefined){const pool=Array.from({length:52},(_,i)=>i).filter(c=>c%13+2!==7);card=pool[serverRandom(pool.length)];}return card;}};
    const state=applyCommand(store,uid,command,env);
    // The private account commits first, so realtime game acknowledgement does
    // not wait for the ranking projection. A projection failure never rolls back a hand.
    try{publishLeaderboard({read:id=>databaseRequest('/leaderboard/'+id),compareAndSet:(id,etag,value)=>!databaseRequest('/leaderboard/'+id,'put',value,etag).conflict},player,state);}catch(e){console.warn('Ranking projection deferred; next action or login repairs it.');}
    return jsonResponse({ok:true,state});
  }catch(error){return jsonResponse({ok:false,error:{code:error instanceof GameError?error.code:'unavailable',message:error instanceof GameError?error.message:'連線暫時異常，請重試原操作。'}});}
}
function doGet(){return jsonResponse({service:'golden-5pk-secure-game',version:2});}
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
  databaseRequest('/serviceStatus','put',{gameEnabled:true,version:2,apiUrl});
  console.log('安全遊戲已啟用。');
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
}
