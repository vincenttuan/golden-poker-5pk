import {mountUpdates} from './client-update.js?v=2.5.5';
import {createArcadeAuth} from './arcade-auth.js?v=2.5.5';
import {setupAuthControls} from './auth-controls.js?v=2.5.5';
import {isDeveloper,createPresence,watchPresence} from './presence.js?v=2.5.5';
import {setupLeaderboard} from './leaderboard.js?v=2.5.5';
import {PAYTABLE,MAX_BET,nextBet,adjustBet,freshState,toggleHold,taiwanDate} from './engine.js?v=2.5.5';
import {ArcadeSound} from './sound.js?v=2.5.5';
import {cardMarkup} from './cards.js?v=2.5.5';
import {animateCollection,collectionTiming,withCollectionFeedback} from './collection.js?v=2.5.5';
import {createUsageNotice} from './arcade-usage.js?v=2.5.5';

const $=id=>document.getElementById(id);const renderedHTML=new Map();const html=(id,value)=>{if(renderedHTML.get(id)!==value){$(id).innerHTML=value;renderedHTML.set(id,value);}};const number=n=>n.toLocaleString('en-US');
const sound=new ArcadeSound();let state=freshState(),service=null,user=null,busy=false,connected=false,unsubscribe=null,masked=new Set(),notification=null,animationId=0,pendingState=null,draftBet=null;
const usageNotice=createUsageNotice({container:$('usageNotice'),gameId:'golden-poker-5pk',getAccountKey:()=>user?.providerData?.find(p=>p.providerId==='google.com')?.uid||null});
let authPending=false,reconnectPlayer=null,bootError=false;
let rankAPI=null,rankDB=null,stopRanking=null,rankingPresence=null,playerPresence=null,rankingGeneration=0;
const leaderboard=setupLeaderboard({document,onVisibility:()=>syncRanking()});
function syncRanking(){
  const token=++rankingGeneration;stopRanking?.();stopRanking=null;rankingPresence?.close();rankingPresence=null;leaderboard.presence(null);
  if(!leaderboard.open||document.hidden||!user||!rankAPI||!connected)return;
  if(isDeveloper(user))rankingPresence=watchPresence(rankAPI,rankDB,next=>{if(token===rankingGeneration)leaderboard.presence(next);});
  stopRanking=rankAPI.onValue(rankAPI.query(rankAPI.ref(rankDB,'leaderboard'),rankAPI.orderByChild('credits'),rankAPI.limitToLast(100)),snapshot=>{
    if(token!==rankingGeneration)return;const entries=snapshot.val();leaderboard.update(entries);rankingPresence?.update(entries);
  },()=>{if(token===rankingGeneration)leaderboard.update(null,'排行榜暫時無法讀取，請關閉後重試。');});
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let collectionPreview=null,collectionController=null;
let preferences={};try{preferences=JSON.parse(localStorage.getItem('5pk-preferences')||'{}');}catch{}
sound.enabled=preferences.sound!==false;sound.musicEnabled=preferences.music??sound.enabled;sound.volume=typeof preferences.volume==='number'?Math.max(0,Math.min(1,preferences.volume)):.32;
if(preferences.crt===false)$('screen').classList.remove('crt');
const account=document.createElement('div');account.className='account-bar';account.innerHTML='<span class="account-name" id="accountName">正在連接遊戲…</span><div class="account-buttons"><button id="retryButton" hidden>確認上次操作</button><button id="dailyButton" disabled>每日領取 ＋150</button><button id="loginButton" disabled>Google 登入</button><button id="syncLoginButton" hidden>同步三款登入</button><button id="logoutButton" hidden>三款一起登出</button></div>';
document.querySelector('.marquee').after(account);
$('coinButton').remove();document.querySelector('.cabinet-footer>span:first-child').innerHTML='<i></i> 押分可調・虛擬積分';
document.querySelector('.screen-top>span:last-child').innerHTML='押分 <b>＋10／－10</b>';
$('betButton').outerHTML='<div class="bet-adjust" role="group" aria-label="調整下一局押分"><small>調整押分</small><div><button id="betDown" aria-label="押分減少 10" disabled>−10</button><button id="betUp" aria-label="押分增加 10" disabled>＋10</button></div><span id="betHint">沿用上一局</span></div>';
document.querySelector('.dialog-body ol').innerHTML='<li><b>Google 登入：</b>每個帳號首次獲得 500 遊戲分。</li><li><b>開始發牌：</b>發牌前可用＋10／－10調整押分。下一局沿用上局押分，餘額不足則押剩餘積分；0 分不能開局。牌局開始後押分固定，獎分＝本局押分×倍率。</li><li><b>選擇不要的牌：</b>預設保留全部。點選不要的牌，牌會上移並標示「換掉」；再點一次可取消。</li><li><b>換牌、收分：</b>只換掉選中的牌，其餘保留；沒選牌則按「確定」保留全部。每局換牌一次，依最高牌型計分，可直接按大／小挑戰，或按收分。</li>';
document.querySelectorAll('#helpDialog .dialog-body p')[2].textContent='每日可領 150 分，依台灣時間 00:00 換日，每帳號每天一次。進度儲存在 Firebase，重新登入會接續原牌局。此為復古風格重現，使用原創合成音效與範例倍率。';
document.querySelector('.shortcut').textContent='鍵盤：1–5 選擇不要的牌 · Space 開始／換牌 · C 收分 · ← 小 · → 大 · M 音效';

function savePreferences(){try{localStorage.setItem('5pk-preferences',JSON.stringify({sound:sound.enabled,music:sound.musicEnabled,volume:sound.volume,crt:$('screen').classList.contains('crt')}));}catch{}}
sound.onMusicState=status=>{const labels={playing:'播放中',paused:'已暫停',waiting:'點擊畫面開始',off:'已關閉'};$('musicButton').title='背景音樂：'+labels[status];$('musicButton').setAttribute('aria-label','背景音樂：'+labels[status]);$('musicButton').dataset.state=status;};
function renderSound(){ $('musicButton').setAttribute('aria-pressed',String(sound.musicEnabled));$('musicButton').querySelector('span').textContent=`音樂 ${sound.musicEnabled?'開':'關'}`;sound.syncMusic(); $('soundButton').setAttribute('aria-pressed',String(sound.enabled));$('soundButton').querySelector('span').textContent=`音效 ${sound.enabled?'開':'關'}`;$('volume').value=Math.round(sound.volume*100);$('volumeValue').value=`${Math.round(sound.volume*100)}%`;$('crtButton').setAttribute('aria-pressed',String($('screen').classList.contains('crt')));}
function message(){
  if(notification)return notification;
  if(collectionPreview)return [collectionPreview.win>0?'得分轉入 CREDIT':'正在確認收分…',`收分速度 ×${collectionPreview.speed}・${collectionPreview.win>0?'得分減少，積分增加':'確認完成即可繼續遊戲'}`];
  if(!user)return ['Google 登入・開始遊戲','首次 500 分・每日可領 150 分'];
  if(!service)return ['正在讀取你的牌局','請稍候'];
  if(!service.readyForPlay)return ['正在讀取雲端存檔','連線較慢時可按「重新連線」，不會重設積分'];
  if(service.enabled===false)return ['遊戲維護中','請稍後再試，積分與進度會保留'];
  if(service.pending&&!busy)return ['正在確認上次操作','請按「確認上次操作」，不會重複扣分'];
  if(!connected)return ['連線中斷・請稍候','恢復連線後可繼續原牌局'];
  if(busy)return ['請稍候…','正在開牌與儲存進度'];
  if(state.phase==='holding')return ['請選擇不要的牌',`已選 ${state.held.filter(h=>!h).length} 張換掉・${state.held.every(Boolean)?'按「確定」保留全部':'再點取消，選好後按「換牌」'}`];
  if(state.phase==='guess')return ['猜大或小・得分再加倍','也可以按「收分」領取目前得分'];
  if(state.phase==='win')return [state.doubleOutcome===true?'猜中了！得分加倍':`${state.result?.name||'中獎'}！恭喜得分`,state.doubles>=5?'已完成五次比大小，請按收分':'按「大／小」挑戰，或按「收分」領取'];
  if(state.credits<=0)return ['積分不足・今天打卡了嗎？','每日可領取 150 分，台灣時間 00:00 更新'];
  if(state.doubleOutcome===false)return ['本次未猜中・再接再厲','按開始進行下一局'];
  if(state.result?.multiplier===0)return ['再接再厲・下一把好牌',`按開始，本局押 ${number(selectedBet())} 分`];
  return ['歡迎光臨・請按開始發牌',`本局押 ${number(selectedBet())} 分・J 以上一對起獎`];
}
function selectedBet(){return state.phase==='ready'?nextBet(state,draftBet??state.bet):state.bet;}
function changeBet(delta){if(busy||!service||!connected||service.pending||service.enabled===false||state.phase!=='ready')return;draftBet=adjustBet(state,selectedBet(),delta);notification=null;void sound.unlock();sound.play('button');render();}
function renderMeters(){
  $('credits').textContent=user?number(collectionPreview?.credits??state.credits):'—';
  $('win').textContent=collectionPreview?number(collectionPreview.win):busy?'…':number(state.win);
  $('doubleStake').textContent=$('win').textContent;
}
function render(){
  const live=Boolean(!authPending&&user&&service?.readyForPlay&&service.enabled!==false&&!service.pending&&connected&&!busy);const hold=live&&state.phase==='holding';
  renderMeters();$('bet').textContent=number(selectedBet());
  $('screen').classList.toggle('is-collecting',Boolean(collectionPreview));
  for(const [key,rows]of [['payoutLeft',PAYTABLE.slice(0,5)],['payoutRight',PAYTABLE.slice(5)]]){html(key,rows.map(p=>`<div class="payout-row ${!busy&&state.result?.id===p.id?'active':''}"><span>${p.name}</span><strong>${number(p.multiplier)}<small>×</small></strong></div>`).join(''));}
  const [title,subtitle]=message();$('message').textContent=title;$('submessage').textContent=subtitle;
  const display=state.hand.length?state.hand:[8,9,10,11,12];
  html('cards',display.map((card,i)=>`<div class="card-slot">${cardMarkup(card,{back:masked.has(i),discard:state.phase==='holding'&&!state.held[i],enabled:hold,index:i})}<div class="hold-indicator">${state.phase==='holding'?(!state.held[i]?'換掉':'保留'):`－ ${i+1} －`}</div></div>`).join(''));
  const doubling=state.phase==='guess'||state.doubleCard!==null||(busy&&masked.has('guess'));
  $('cards').hidden=doubling;$('doublePanel').hidden=!doubling;
  html('doubleCard',cardMarkup(state.doubleCard??0,{back:state.doubleCard===null||(busy&&!collectionPreview)}));
  $('startButton').disabled=!live||!['ready','holding'].includes(state.phase)||(state.phase==='ready'&&state.credits<=0);
  $('betDown').disabled=!live||state.phase!=='ready'||selectedBet()<=Math.min(10,state.bet,state.credits);
  $('betUp').disabled=!live||state.phase!=='ready'||selectedBet()>=Math.min(state.credits,MAX_BET);
  $('betHint').textContent=state.phase!=='ready'?'本局押分已鎖定':state.credits===0?'積分不足':(draftBet??state.bet)>state.credits?'已降至剩餘積分':'下一局沿用押分';
  $('startButton').querySelector('strong').textContent=state.phase==='holding'?(state.held.every(Boolean)?'確 定':'換 牌'):'開 始';
  $('collectButton').disabled=!live||!['win','guess'].includes(state.phase);
  $('collectButton').querySelector('strong').textContent=collectionPreview?'收分中':'收 分';
  $('smallButton').disabled=$('bigButton').disabled=!live||!['win','guess'].includes(state.phase)||state.doubles>=5;
  const claimed=state.lastDaily===taiwanDate();$('dailyButton').disabled=!live||state.phase!=='ready'||claimed;$('dailyButton').textContent=claimed?'今日已領':'每日領取 ＋150';
  $('retryButton').hidden=!bootError&&(!user||busy||(!service?.pending&&service?.readyForPlay&&connected));$('retryButton').disabled=busy||authPending;$('retryButton').textContent=service?.pending?'確認上次操作':'重新連線';
  $('logoutButton').hidden=!user;$('logoutButton').disabled=busy||authPending;$('syncLoginButton').disabled=busy||authPending;$('loginButton').hidden=Boolean(user);
  $('roundInfo').textContent=`局數 ${String(state.rounds).padStart(4,'0')}`;
  $('bottomHint').textContent=innerWidth<600?'點選不要的牌・上移即換掉':'按 1–5 選擇不要的牌・空白鍵開始';
  if(user)$('accountName').textContent=user.displayName||'玩家';
  $('saveStatus').textContent=user?(busy?'正在儲存…':connected?'Firebase 已連線・進度自動儲存':'連線中斷'):'登入後同步遊戲進度';
}
function notify(title,subtitle=''){notification=[title,subtitle];render();}
function errorMessage(error){const code=error?.code||'';if(code.includes('popup-closed'))return '登入視窗已關閉，請再按 Google 登入。';if(code.includes('popup-blocked'))return '請允許瀏覽器開啟登入視窗。';if(code.includes('unauthorized-domain'))return '登入網域尚未授權，請聯絡開發者。';if(code.includes('network'))return '網路連線異常，請稍後重試。';if(code.includes('permission'))return '無法存取遊戲資料，請重新登入。';return error?.message||'操作未完成，請稍後重試。';}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,reduced.matches?0:ms));
async function execute(action,payload={}){
  if(authPending||busy||!service||!connected)return;
  if(service.pending){action=service.pending.action;payload=service.pending.payload;}
  const old=state;const token=++animationId;busy=true;notification=null;
  const collecting=action==='collect'&&old.win>0;
  const controller=collecting?new AbortController():null;
  if(collecting){collectionController=controller;collectionPreview={win:old.win,credits:old.credits,speed:collectionTiming(old.win).speed};}
  if(action==='guess')masked=new Set(['guess']);
  if(action==='deal')masked=new Set([0,1,2,3,4]);
  if(action==='draw')masked=new Set(payload.held.map((h,i)=>h?-1:i).filter(i=>i>=0));
  $('screen').classList.add('is-processing');render();
  void sound.unlock();sound.play('button');
  try{
    const confirm=()=>service.execute(action,payload,old.revision);
    const next=collecting?await withCollectionFeedback({confirm,controller,
      animate:signal=>{
        if(document.hidden||reduced.matches||signal.aborted){if(token===animationId){collectionPreview={...collectionPreview,win:0,credits:old.credits+old.win};render();}return;}
        // 7PK sounds the initial reading, then the first update over 60 ms later.
        let lastSound=0;
        return animateCollection({amount:old.win,credits:old.credits,signal,onStep:values=>{
          if(token!==animationId)return;
          collectionPreview={...collectionPreview,...values};renderMeters();
          if(performance.now()-lastSound>60){sound.play('count');lastSound=performance.now();}
          if(values.win===0)render();
        }});
      },onWaiting:()=>{if(token===animationId)render();}
    }):await confirm();if(token!==animationId)return;
    collectionPreview=null;collectionController=null;
    state=next;draftBet=null;
    if(action==='deal'||action==='draw'){
      const indexes=action==='deal'?[0,1,2,3,4]:payload.held.map((h,i)=>!h?i:-1).filter(i=>i>=0);masked=new Set(indexes);render();
      for(const i of indexes){await wait(90);if(token!==animationId)return;masked.delete(i);sound.play('card');render();}
      await wait(50);
    }else if(action==='guess'){render();sound.play('double');await wait(280);}
    if(token!==animationId)return;
    busy=false;masked.clear();
    if(action==='draw'||action==='guess'){
      sound.play(state.win>0?(state.win>=250?'jackpot':'win'):'lose');
      if(state.win){$('screen').classList.remove('flash-win');void $('screen').offsetWidth;$('screen').classList.add('flash-win');}
    }
    if(action==='collect'){sound.play('collect');notification=[`已收分 ＋${number(old.win)}`,'積分已儲存，按開始再玩一局'];}
    if(action==='daily'){sound.play('coin');notification=['每日獎勵 ＋150 分','明天台灣時間 00:00 後可再次領取'];}
    if(action==='double')sound.play('double');
    render();
  }catch(error){if(token!==animationId)return;collectionPreview=null;collectionController=null;busy=false;masked.clear();notify('操作未完成',errorMessage(error));}
  finally{if(token===animationId)$('screen').classList.remove('is-processing');if(token===animationId&&pendingState){if(pendingState.revision>state.revision){state=pendingState;draftBet=null;}pendingState=null;render();}}
}
function selectDiscard(i){if(authPending||busy||!user||!service||!connected||state.phase!=='holding')return;state=toggleHold(state,i);notification=null;void sound.unlock();sound.play(state.held[i]?'release':'hold');render();}
function start(){if($('startButton').disabled)return;execute(state.phase==='holding'?'draw':'deal',state.phase==='holding'?{held:[...state.held]}:{bet:selectedBet()});}
$('cards').addEventListener('click',e=>{const b=e.target.closest('[data-card]');if(b)selectDiscard(Number(b.dataset.card));});
$('retryButton').onclick=()=>{if(bootError){location.reload();return;}if(service?.pending&&connected&&service.readyForPlay)void execute('retry');else if(user)void reconnectPlayer?.(user);};
$('betDown').onclick=()=>changeBet(-10);$('betUp').onclick=()=>changeBet(10);
$('startButton').onclick=start;$('collectButton').onclick=()=>execute('collect');$('smallButton').onclick=()=>execute('guess',{choice:'small'});$('bigButton').onclick=()=>execute('guess',{choice:'big'});$('dailyButton').onclick=()=>execute('daily');
$('soundButton').onclick=async()=>{sound.enabled=!sound.enabled;await sound.unlock();sound.play('button');savePreferences();renderSound();};
$('musicButton').onclick=async()=>{sound.musicEnabled=!sound.musicEnabled;if(sound.musicEnabled)await sound.unlock();savePreferences();renderSound();};
$('crtButton').onclick=()=>{$('screen').classList.toggle('crt');savePreferences();renderSound();};
$('helpButton').onclick=()=>{$('helpDialog').showModal();};$('closeHelp').onclick=()=>{$('helpDialog').close();};$('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog')){const b=$('helpDialog').getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('helpDialog').close();}});
$('volume').oninput=e=>{sound.volume=Number(e.target.value)/100;savePreferences();renderSound();};$('testSound').onclick=async()=>{sound.enabled=true;await sound.unlock();sound.play('win');savePreferences();renderSound();};
$('fullscreenButton').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else notify('此瀏覽器未提供全螢幕','可使用瀏覽器選單隱藏工具列');}catch{notify('無法進入全螢幕','可繼續在目前視窗遊玩');}};
document.addEventListener('keydown',e=>{if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||($('helpDialog').open||$('loginDialog').open||$('leaderboardDialog').open)||['INPUT','TEXTAREA','SELECT','BUTTON'].includes(document.activeElement?.tagName))return;const key=e.key.toLowerCase();if(/^[1-5]$/.test(key)){e.preventDefault();selectDiscard(Number(key)-1);}else if(key===' '){e.preventDefault();start();}else if(key==='c')$('collectButton').click();else if(key==='arrowleft'){e.preventDefault();$('smallButton').click();}else if(key==='arrowright'){e.preventDefault();$('bigButton').click();}else if(key==='m')$('soundButton').click();});
document.addEventListener('pointerdown',()=>{void sound.unlock();});document.addEventListener('keydown',()=>{void sound.unlock();},{once:true});
function skipCollection(){if(collectionPreview){collectionController?.abort();collectionPreview={...collectionPreview,credits:collectionPreview.credits+collectionPreview.win,win:0};render();}}
document.addEventListener('visibilitychange',()=>{sound.syncMusic();syncRanking();if(document.hidden)skipCollection();else render();});window.addEventListener('pagehide',()=>{skipCollection();sound.stopMusic();});window.addEventListener('resize',()=>{render();});setInterval(()=>{if(!busy)render();},30000);
renderSound();render();

async function boot(){
  const [appSdk,authAPI,databaseAPI,{ScriptGameService}]=await Promise.all([
    import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js'),
    import('./secure-service.js?v=2.5.5')
  ]);
  const arcade=await createArcadeAuth({appSdk,authSdk:authAPI,gameId:'golden-poker-5pk',migrateLegacyDefault:true});
  const {app,auth}=arcade,db=databaseAPI.getDatabase(app);rankAPI=databaseAPI;rankDB=db;
  databaseAPI.onValue(databaseAPI.ref(db,'.info/connected'),snapshot=>{connected=snapshot.val()===true;syncRanking();render();});
  const authControls=setupAuthControls({arcade,$,isBusy:()=>busy,userAgent:navigator.userAgent,errorMessage,notify,
    onPending:value=>{authPending=value;render();},beforeLogout:()=>{void playerPresence?.close();playerPresence=null;}
  });
  reconnectPlayer=async nextUser=>{
    const token=++animationId;void playerPresence?.close();playerPresence=null;collectionController?.abort();collectionController=null;collectionPreview=null;service?.dispose?.();unsubscribe?.();unsubscribe=null;user=nextUser;service=null;state=freshState();draftBet=null;busy=false;masked.clear();pendingState=null;notification=null;leaderboard.session(user?{uid:user.uid,developer:isDeveloper(user)}:null);syncRanking();render();
    authControls.onUser(user);
    void usageNotice.refresh();
    if(!user){$('accountName').textContent='登入，接續你的遊戲';return;}
    playerPresence=createPresence(databaseAPI,db,user.uid);
    const currentService=new ScriptGameService(databaseAPI,db,user,{onUsage:usage=>{if(service===currentService&&user?.uid===nextUser.uid)return usageNotice.observe(usage);}});
    service=currentService;render();
    try{
      const saved=await currentService.load();if(token!==animationId){currentService.dispose();return;}state=saved;service=currentService;notification=null;render();
      unsubscribe=service.subscribe(newState=>{if(busy){pendingState=newState;return;}if(newState.revision>state.revision){state=newState;draftBet=null;notification=null;}render();},error=>notify('讀取存檔失敗',errorMessage(error)));
    }catch(error){
      if(token!==animationId){currentService.dispose();return;}
      // Initialization may have committed despite a lost HTTP response. Keep the
      // subscription and original pending ID so the recovery button works here too.
      service=currentService;state=currentService.latest||freshState();
      unsubscribe=service.subscribe(newState=>{if(busy){pendingState=newState;return;}if(!Number.isSafeInteger(state.revision)||newState.revision>state.revision){state=newState;draftBet=null;}if(service.readyForPlay)notification=null;render();});
      notify('無法載入遊戲',errorMessage(error)+' 可確認上次操作或重新整理。');
    }
  };
  authAPI.onAuthStateChanged(auth,reconnectPlayer);
  window.addEventListener('online',()=>{if(user&&!busy&&(!service?.readyForPlay||!connected))void reconnectPlayer(user);});
}
const bootTimer=setTimeout(()=>{bootError=true;notify('連線較慢','可按「重新連線」；連線恢復後會自動繼續。');},10000);
mountUpdates(document.querySelector('.topbar'),
  ()=>!!service&&connected&&!busy&&!authPending&&!service.pending&&!pendingState&&!collectionPreview&&state.phase==='ready'&&state.win===0,
  ()=>draftBet===null);
boot().then(()=>{clearTimeout(bootTimer);bootError=false;render();}).catch(error=>{clearTimeout(bootTimer);bootError=true;$('accountName').textContent='連線未完成';notify('遊戲連線失敗',`${errorMessage(error)} 可按「重新連線」。`);});
