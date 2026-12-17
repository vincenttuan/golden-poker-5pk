import {freshState,normalizeState,validSaved,deal,draw,collect,startDouble,guess,claimDaily,shuffledDeck} from './engine.js?v=2.1.0';

// Transport-neutral action contract. UI never submits a balance or a winning hand.
// Only the isolated local preview executes this reducer; production uses secure-service.js.
export function reduceAction(current,action,payload={},random={}) {
  let s=normalizeState(current); if(!validSaved(s))throw new Error('存檔格式異常，請聯絡開發者。');
  if(action==='deal')return deal(s,random.deck,payload.bet??s.bet);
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
// Explicit, isolated local QA adapter. Only used by the non-deployed preview HTML.
export class LocalPreviewService {
  constructor(){this.state={...freshState(),revision:0};}
  async load(){return this.state;}
  subscribe(){return ()=>{};}
  async execute(action,payload,revision){if(revision!==this.state.revision)throw new Error('牌局已更新。');this.state={...reduceAction(this.state,action,payload),revision:revision+1};return this.state;}
}
