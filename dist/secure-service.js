import {normalizeState} from './engine.js?v=2.3.2';
import {createQuotaGuard} from './arcade-quota.js';
const error=(code,message)=>Object.assign(new Error(message),{code});
export class ScriptGameService {
  constructor(api,db,user,{fetcher=(...args)=>globalThis.fetch(...args),storage=globalThis.sessionStorage,profileStorage=globalThis.localStorage,quotaGuard=createQuotaGuard(),onUsage=()=>{},timeout=12000,loadTimeout=12000,fallbackDelay=2500,probeDelay=3000}={}){
    this.api=api;this.db=db;this.user=user;this.fetcher=fetcher;this.storage=storage;this.timeout=timeout;
    this.onUsage=onUsage;this.quotaGuard=quotaGuard;this.profileStorage=profileStorage;this.loadTimeout=loadTimeout;this.fallbackDelay=fallbackDelay;this.probeDelay=probeDelay;this.controllers=new Set();
    this.key='5pk-pending:'+user.uid;this.listeners=new Set();this.waiters=new Set();this.latest=null;this.status=null;this.pending=null;this.closed=false;
    try{this.pending=JSON.parse(storage?.getItem(this.key)||'null');}catch{}
    this.ready=new Promise((resolve,reject)=>{
      this.acceptSaved=value=>{if(this.closed)return;if(value)this.receive(value);this.savedReady=true;resolve(value);};
      this.stop=api.onValue(api.ref(db,`accounts/${user.uid}/public`),snap=>this.acceptSaved(snap.val()),reject);
    });
    this.statusReady=new Promise((resolve,reject)=>{
      this.acceptStatus=value=>{if(this.closed)return;this.status=value;this.statusLoaded=true;resolve();for(const cb of this.listeners)if(this.latest)cb(this.latest);};
      this.stopStatus=api.onValue(api.ref(db,'serviceStatus'),snap=>this.acceptStatus(snap.val()),reject);
    });
  }
  get enabled(){return this.status?.gameEnabled===true;}
  get readyForPlay(){return !!this.latest&&this.statusLoaded===true;}
  receive(value){
    if(!value||value.version!==2||!Number.isSafeInteger(value.revision))throw error('data-loss','存檔格式不正確。');
    const next=normalizeState(value);
    if(!this.latest||next.revision>=this.latest.revision)this.latest=next;
    // Realtime acknowledgement skips the Apps Script response redirect latency.
    for(const waiter of this.waiters)waiter(this.latest);
    if(this.pending&&this.latest.receipts?.[this.pending.requestId]!==undefined)this.clearPending();
    for(const cb of this.listeners)cb(this.latest);
  }
  clearPending(){this.pending=null;try{this.storage?.removeItem(this.key);}catch{}}
  async load(){
    let deadline,fallback;
    try{
      fallback=setTimeout(()=>{void this.readInitialFallback().catch(()=>{});},this.fallbackDelay);
      const [saved]=await Promise.race([Promise.all([this.ready,this.statusReady]),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(error('load-timeout','讀取存檔逾時，請按「重新連線」；積分與牌局會保留。')),this.loadTimeout);})]);
      if(this.closed)throw error('cancelled','帳號已切換。');
      if(saved){if(!this.pending)void this.syncRankingProfile();return this.latest;}
      return this.execute('init',{},0);
    }finally{clearTimeout(deadline);clearTimeout(fallback);}
  }
  async readInitialFallback(){
    if(this.closed||!this.api.get)return;
    await Promise.allSettled([
      ...(!this.savedReady?[this.api.get(this.api.ref(this.db,`accounts/${this.user.uid}/public`)).then(s=>this.acceptSaved(s.val()))]:[]),
      ...(!this.statusLoaded?[this.api.get(this.api.ref(this.db,'serviceStatus')).then(s=>this.acceptStatus(s.val()))]:[])
    ]);
  }
  async syncRankingProfile({repair=false}={}){
    // First observation and unchanged profiles require no backend POST. Normal
    // game commands already publish the server-verified Google profile.
    const key='5pk-profile-sync:'+this.user.uid,identity=JSON.stringify([this.user.displayName||'',this.user.photoURL||'']);
    let timer,controller;
    try{if(this.profileSyncing||!this.enabled||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(this.status.apiUrl||''))return;
      let previous;try{previous=JSON.parse(this.profileStorage?.getItem(key)||'null');}catch{}
      if(!repair&&(!previous||previous.identity===identity)){
        if(!previous)try{this.profileStorage?.setItem(key,JSON.stringify({identity}));}catch{}
        return;
      }
      if(previous?.attemptAt&&Date.now()-previous.attemptAt<300000)return;
      this.quotaGuard.assertAllowed();
      try{this.profileStorage?.setItem(key,JSON.stringify({...previous,attemptAt:Date.now()}));}catch{}
      this.profileSyncing=true;controller=new AbortController();this.controllers.add(controller);timer=setTimeout(()=>controller.abort(),this.timeout);
      const idToken=await this.user.getIdToken();if(this.closed||controller.signal.aborted)return;
      this.quotaGuard.assertAllowed();
      const response=await this.fetcher(this.status.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',signal:controller.signal,body:JSON.stringify({idToken,command:{action:'init',payload:{},revision:0,requestId:'r-'+crypto.randomUUID()}})});
      if(response.ok){const result=await response.json();if(this.closed||controller.signal.aborted)return;this.observeUsage(result.usage);this.quotaGuard.observe(result.error);this.quotaGuard.observe(result.quota);if(result.ok===true)this.profileStorage?.setItem(key,JSON.stringify({identity}));}
    }catch{}finally{clearTimeout(timer);if(controller){this.controllers.delete(controller);this.profileSyncing=false;}}
  }
  subscribe(callback){this.listeners.add(callback);return ()=>this.listeners.delete(callback);}
  observeUsage(usage){if(!this.closed&&usage)try{Promise.resolve(this.onUsage(usage)).catch(()=>{});}catch{/* Advisory UI must never affect the game outcome. */}}
  dispose(){this.closed=true;this.stop?.();this.stopStatus?.();for(const controller of this.controllers)controller.abort();this.controllers.clear();this.listeners.clear();this.waiters.clear();}
  async execute(action,payload,revision){
    if(this.closed)throw error('cancelled','帳號已切換。');
    if(!this.enabled)throw error('maintenance','安全升級或維護中，請稍後再試。');
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(this.status.apiUrl||''))throw error('unavailable','遊戲後端尚未設定。');
    if(this.inflight)throw error('busy','操作正在確認。');
    if(this.pending&&this.latest?.receipts?.[this.pending.requestId]!==undefined){this.clearPending();return this.latest;}
    // Block before allocating a new command, while retaining any old command.
    this.quotaGuard.assertAllowed();
    const command=this.pending||{action,payload,revision,requestId:'r-'+crypto.randomUUID()};
    this.pending=command;try{this.storage?.setItem(this.key,JSON.stringify(command));}catch{}
    const started=performance.now();let timer,ack,probe,receiptConfirmed=false,expired=false;
    const controller=new AbortController();this.controllers.add(controller);
    const releaseTransport=()=>{clearTimeout(timer);controller.abort();this.controllers.delete(controller);};
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;releaseTransport();reject(error('timeout','尚未確認結果，請按「確認上次操作」，不會重複扣分。'));},this.timeout);});
    this.inflight=true;
    const confirmed=new Promise(resolve=>{
      ack=s=>{if(command.action==='init'||s.receipts?.[command.requestId]!==undefined){receiptConfirmed=true;resolve(s);}};
      this.waiters.add(ack);if(this.latest)ack(this.latest);
    });
    const http=(async()=>{
      const idToken=await this.user.getIdToken();
      if(this.closed||controller.signal.aborted)throw error('cancelled','帳號或連線已變更，請確認原操作。');
      if(receiptConfirmed)return this.latest;
      this.quotaGuard.assertAllowed();
      const response=await this.fetcher(this.status.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',signal:controller.signal,body:JSON.stringify({idToken,command})});
      if(this.closed||expired||controller.signal.aborted)throw error('cancelled','帳號或連線已變更。');
      if(!response.ok)throw error('unavailable','網路回應延遲，請按「確認上次操作」。');
      const result=await response.json();
      if(this.closed||expired||controller.signal.aborted)throw error('cancelled','帳號或連線已變更。');
      this.observeUsage(result.usage);
      this.quotaGuard.observe(result.error);this.quotaGuard.observe(result.quota);
      if(!result.ok)throw Object.assign(error(result.error?.code||'unavailable',result.error?.message||'操作未完成。'),{reason:result.error?.reason,scope:result.error?.scope,retryAfterMs:result.error?.retryAfterMs});
      // A realtime receipt already settled this command. Late HTTP may carry an
      // advisory, but must not touch state/pending belonging to the next command.
      if(!receiptConfirmed)this.receive(result.state);
      return this.latest||normalizeState(result.state);
    })().finally(releaseTransport);
    // One bounded read can find a committed receipt when the live event or HTTP
    // redirect is delayed. Never re-send a write or guess the resulting balance.
    if(this.api.get)probe=setTimeout(()=>{if(!this.closed)void this.api.get(this.api.ref(this.db,`accounts/${this.user.uid}/public`)).then(s=>{if(!this.closed&&s.val())this.receive(s.val());}).catch(()=>{});},this.probeDelay);
    try{
      const value=await Promise.race([http,confirmed,deadline]);
      this.clearPending();this.lastLatency=Math.round(performance.now()-started);return value;
    }catch(e){
      // A timeout or dropped response retains its original request ID.
      if(['invalid-argument','request-reused','conflict','rate-limited','failed-precondition','already-claimed','out-of-range','data-loss','migration-required'].includes(e.code))this.clearPending();
      throw e;
    }finally{clearTimeout(probe);if(!receiptConfirmed)releaseTransport();this.waiters.delete(ack);this.inflight=false;}
  }
}
