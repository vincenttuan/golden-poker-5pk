import {normalizeState} from './engine.js?v=2.3.2';
const error=(code,message)=>Object.assign(new Error(message),{code});
export class ScriptGameService {
  constructor(api,db,user,{fetcher=(...args)=>globalThis.fetch(...args),storage=globalThis.sessionStorage,timeout=20000}={}){
    this.api=api;this.db=db;this.user=user;this.fetcher=fetcher;this.storage=storage;this.timeout=timeout;
    this.key='5pk-pending:'+user.uid;this.listeners=new Set();this.waiters=new Set();this.latest=null;this.status=null;this.pending=null;this.closed=false;
    try{this.pending=JSON.parse(storage?.getItem(this.key)||'null');}catch{}
    this.ready=new Promise((resolve,reject)=>{
      this.stop=api.onValue(api.ref(db,`accounts/${user.uid}/public`),snap=>{const v=snap.val();if(v)this.receive(v);resolve(v);},reject);
    });
    this.statusReady=new Promise((resolve,reject)=>{
      this.stopStatus=api.onValue(api.ref(db,'serviceStatus'),snap=>{this.status=snap.val();resolve();for(const cb of this.listeners)if(this.latest)cb(this.latest);},reject);
    });
  }
  get enabled(){return this.status?.gameEnabled===true;}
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
    const [saved]=await Promise.all([this.ready,this.statusReady]);
    if(saved){if(!this.pending)void this.syncRankingProfile();return this.latest;}
    return this.execute('init',{},0);
  }
  async syncRankingProfile(){
    // Refresh verified Google profile and ranking after login without delaying
    // gameplay, creating a pending command, or accepting a client score.
    try{if(!this.enabled||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(this.status.apiUrl||''))return;const idToken=await this.user.getIdToken();if(this.closed)return;
      await this.fetcher(this.status.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',body:JSON.stringify({idToken,command:{action:'init',payload:{},revision:0,requestId:'r-'+crypto.randomUUID()}})});
    }catch{}
  }
  subscribe(callback){this.listeners.add(callback);return ()=>this.listeners.delete(callback);}
  dispose(){this.closed=true;this.stop?.();this.stopStatus?.();this.listeners.clear();this.waiters.clear();}
  async execute(action,payload,revision){
    if(this.closed)throw error('cancelled','帳號已切換。');
    if(!this.enabled)throw error('maintenance','安全升級或維護中，請稍後再試。');
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(this.status.apiUrl||''))throw error('unavailable','遊戲後端尚未設定。');
    if(this.inflight)throw error('busy','操作正在確認。');
    const command=this.pending||{action,payload,revision,requestId:'r-'+crypto.randomUUID()};
    this.pending=command;try{this.storage?.setItem(this.key,JSON.stringify(command));}catch{}
    const started=performance.now();let timer,ack;
    this.inflight=true;
    const confirmed=new Promise(resolve=>{
      ack=s=>{if(command.action==='init'||s.receipts?.[command.requestId]!==undefined)resolve(s);};
      this.waiters.add(ack);if(this.latest)ack(this.latest);
    });
    const http=(async()=>{
      const idToken=await this.user.getIdToken();
      const response=await this.fetcher(this.status.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',body:JSON.stringify({idToken,command})});
      if(!response.ok)throw error('unavailable','網路回應延遲，請按「確認上次操作」。');
      const result=await response.json();
      if(!result.ok)throw error(result.error?.code||'unavailable',result.error?.message||'操作未完成。');
      if(!this.closed)this.receive(result.state);
      return this.latest||normalizeState(result.state);
    })();
    try{
      const value=await Promise.race([http,confirmed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(error('timeout','尚未確認結果，請按「確認上次操作」，不會重複扣分。')),this.timeout);})]);
      this.clearPending();this.lastLatency=Math.round(performance.now()-started);return value;
    }catch(e){
      // A timeout or dropped response retains its original request ID.
      if(['invalid-argument','request-reused','conflict','rate-limited','failed-precondition','already-claimed','out-of-range','data-loss','migration-required'].includes(e.code))this.clearPending();
      throw e;
    }finally{clearTimeout(timer);this.waiters.delete(ack);this.inflight=false;}
  }
}
