export const PAYTABLE = [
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
export function evaluate(hand) {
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
export function shuffledDeck() {
  const deck=Array.from({length:52},(_,i)=>i);
  for(let i=51;i>0;i--){const j=randomInt(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}
  return deck;
}
export function freshState() {return {version:1,credits:1000,bet:10,phase:'ready',hand:[],deck:[],held:[false,false,false,false,false],win:0,result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null,lastDaily:''};}
// Royal flush (1000x) and five doubles (32x) must remain safe integers.
export const MAX_BET=Math.floor(Number.MAX_SAFE_INTEGER/32001);
export function nextBet(s,requested=s.bet){return Math.min(requested,s.credits,MAX_BET);}
export function adjustBet(s,current,delta){
  const floor=Math.min(10,s.bet,s.credits);
  return Math.min(s.credits,MAX_BET,Math.max(floor,current+delta));
}
export function taiwanDate(now=Date.now()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));}
export function claimDaily(s,now=Date.now()){const today=taiwanDate(now);return s.phase==='ready'&&s.lastDaily!==today?{...s,credits:s.credits+200,lastDaily:today}:s;}
export function normalizeState(s){return s?{...freshState(),...s,hand:s.hand||[],deck:s.deck||[],held:s.held||[false,false,false,false,false]}:null;}
export function deal(s,deck=shuffledDeck(),requested=s.bet) {
  if(s.phase!=='ready'||s.credits<=0) return s;
  if(!Number.isSafeInteger(requested)||requested<=0||requested>MAX_BET)throw new Error('Invalid bet');
  const bet=nextBet(s,requested);
  if(deck.length!==52||new Set(deck).size!==52||deck.some(c=>!Number.isInteger(c)||c<0||c>51)) throw new Error('Invalid deck');
  return {...s,bet,credits:s.credits-bet,hand:deck.slice(0,5),deck:deck.slice(5),held:[true,true,true,true,true],phase:'holding',win:0,result:null,doubles:0,doubleCard:null,doubleOutcome:null};
}
export function toggleHold(s,i) {if(s.phase!=='holding'||!Number.isInteger(i)||i<0||i>4)return s;return {...s,held:s.held.map((v,k)=>k===i?!v:v)};}
export function draw(s) {
  if(s.phase!=='holding') return s;
  const deck=[...s.deck];const hand=s.hand.map((c,i)=>s.held[i]?c:deck.shift());const result=evaluate(hand);const win=s.bet*result.multiplier;
  return {...s,hand,deck,win,result,phase:win?'win':'ready',rounds:s.rounds+1};
}
export function collect(s) {return ['win','guess'].includes(s.phase)?{...s,credits:s.credits+s.win,win:0,phase:'ready'}:s;}
export function startDouble(s) {return s.phase==='win'&&s.doubles<5?{...s,phase:'guess',doubleCard:null,doubleOutcome:null}:s;}
export function guess(s,choice,card) {
  if(!['win','guess'].includes(s.phase)||s.doubles>=5||!['big','small'].includes(choice))return s;
  if(card===undefined){const pool=Array.from({length:52},(_,i)=>i).filter(c=>c%13+2!==7);card=pool[randomInt(pool.length)];}
  if(!Number.isInteger(card)||card<0||card>51||card%13+2===7)throw new Error('Invalid double card');
  const rank=card%13+2;const actual=rank>=8&&rank<=13?'big':'small';const success=choice===actual;
  return {...s,win:success?s.win*2:0,phase:success?'win':'ready',doubles:s.doubles+1,doubleCard:card,doubleOutcome:success};
}
export function validSaved(s) {
  if(!s||s.version!==1||!['ready','holding','win','guess'].includes(s.phase))return false;
  if(!['credits','win','rounds','doubles'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)||s.doubles>5||!Number.isSafeInteger(s.bet)||s.bet<=0||s.bet>MAX_BET)return false;
  if(!Array.isArray(s.hand)||![0,5].includes(s.hand.length)||!Array.isArray(s.deck)||!Array.isArray(s.held)||s.held.length!==5||s.held.some(v=>typeof v!=='boolean'))return false;
  const cards=[...s.hand,...s.deck];if(cards.some(c=>!Number.isInteger(c)||c<0||c>51)||new Set(cards).size!==cards.length)return false;
  if(s.phase!=='ready'&&s.hand.length!==5)return false;
  if(s.phase==='holding'&&(s.deck.length!==47||s.win!==0))return false;
  if(['win','guess'].includes(s.phase)&&s.win<=0)return false;
  return true;
}
