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
