import {freshState,normalizeState,validSaved,deal,draw,collect,startDouble,guess,claimDaily,shuffledDeck} from './engine.js';

// Transport-neutral action contract. UI never submits a balance or a winning hand.
// The prototype executes here; move this reducer and randomness to Apps Script later.
export function reduceAction(current,action,payload={},random={}) {
  let s=normalizeState(current); if(!validSaved(s))throw new Error('存檔格式異常，請聯絡開發者。');
  if(action==='deal')return deal(s,random.deck);
  if(action==='draw'){
    if(!Array.isArray(payload.held)||payload.held.length!==5||payload.held.some(v=>typeof v!=='boolean'))throw new Error('保牌資料錯誤。');
    return draw({...s,held:payload.held});
  }
  if(action==='collect')return collect(s);
  if(action==='double')return startDouble(s);
  if(action==='guess')return guess(s,payload.choice,random.card);
  if(action==='daily')return claimDaily(s,random.now);
  throw new Error('不支援的遊戲操作。');
}
export class FirebaseGameService {
  constructor(databaseAPI,database,uid){this.api=databaseAPI;this.db=database;this.uid=uid;this.path=this.api.ref(database,`players/${uid}`);}
  async load(){
    const result=await this.api.runTransaction(this.path,current=>current||{...freshState(),revision:0,createdAt:this.api.serverTimestamp(),updatedAt:this.api.serverTimestamp()},{applyLocally:false});
    const state=normalizeState(result.snapshot.val());if(!validSaved(state))throw new Error('存檔格式異常，沒有覆寫原存檔。');return state;
  }
  subscribe(callback,onError){return this.api.onValue(this.path,snapshot=>{const s=normalizeState(snapshot.val());if(validSaved(s))callback(s);},onError);}
  async execute(action,payload,expectedRevision,requestId=crypto.randomUUID()){
    // Chosen once per request, reused across Firebase transaction retries.
    const random={now:Date.now()};if(action==='deal')random.deck=shuffledDeck();
    if(action==='guess')random.card=shuffledDeck().find(c=>c%13+2!==7);
    let conflict=false;
    const result=await this.api.runTransaction(this.path,current=>{
      if(!current)return; // load() must initialize first; do not manufacture a replacement.
      if(current.lastRequest===requestId)return current;
      if(current.revision!==expectedRevision){conflict=true;return;}
      const next=reduceAction(current,action,payload,random);
      return {...next,revision:current.revision+1,lastRequest:requestId,updatedAt:this.api.serverTimestamp()};
    },{applyLocally:false});
    if(!result.committed)throw new Error(conflict?'另一個視窗已更新牌局，請再操作一次。':'未完成存檔，請確認網路後重試。');
    return normalizeState(result.snapshot.val());
  }
}
// Explicit, isolated local QA adapter. Only used by the non-deployed preview HTML.
export class LocalPreviewService {
  constructor(){this.state={...freshState(),revision:0};}
  async load(){return this.state;}
  subscribe(){return ()=>{};}
  async execute(action,payload,revision){if(revision!==this.state.revision)throw new Error('牌局已更新。');this.state={...reduceAction(this.state,action,payload),revision:revision+1};return this.state;}
}
