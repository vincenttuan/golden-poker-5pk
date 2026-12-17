import test from 'node:test';import assert from 'node:assert/strict';
import {evaluate,freshState,deal,draw,toggleHold,collect,startDouble,guess,claimDaily,taiwanDate,normalizeState,validSaved,shuffledDeck} from '../dist/engine.js';
import {reduceAction} from '../dist/game-service.js';
import {initializeRecord,planAction} from '../server/game.js';
import {randomUUID} from 'node:crypto';
const c=(r,s=0)=>s*13+r-2;
const cases=[['royal',[[10,0],[11,0],[12,0],[13,0],[14,0]]],['straightFlush',[[14,1],[2,1],[3,1],[4,1],[5,1]]],['four',[[9,0],[9,1],[9,2],[9,3],[2,0]]],['fullHouse',[[8,0],[8,1],[8,2],[5,0],[5,1]]],['flush',[[2,1],[5,1],[8,1],[11,1],[14,1]]],['straight',[[14,0],[2,1],[3,2],[4,3],[5,0]]],['threeThrees',[[3,0],[3,1],[3,2],[8,0],[13,1]]],['three',[[7,0],[7,1],[7,2],[5,3],[14,0]]],['twoPair',[[2,0],[2,1],[3,2],[3,3],[8,0]]],['highPair',[[11,0],[11,1],[2,2],[5,3],[8,0]]],['none',[[10,0],[10,1],[2,2],[5,3],[8,0]]]];
const multipliers={royal:1000,straightFlush:100,four:40,fullHouse:10,flush:7,straight:5,threeThrees:33,three:3,twoPair:2,highPair:1,none:0};
for(const [expected,hand] of cases)test(`牌型與後端倍率 ${expected}`,()=>{
 const cards=hand.map(([r,s])=>c(r,s)),result=evaluate(cards);
 assert.equal(result.id,expected);assert.equal(result.multiplier,multipliers[expected]);
 const deck=[...cards,...Array.from({length:52},(_,i)=>i).filter(i=>!cards.includes(i))];
 let r=initializeRecord(null,0);
 const act=(action,payload={})=>{r=planAction(r,{action,payload,revision:r.revision,requestId:'r-'+randomUUID()},{now:r.updatedAt+1000,deck:()=>deck}).record;};
 act('deal',{bet:10});act('draw',{held:Array(5).fill(true)});
 assert.equal(r.public.win,10*multipliers[expected]);
 if(multipliers[expected]){act('collect');assert.equal(r.game.credits,990+10*multipliers[expected]);}
 else assert.equal(r.game.phase,'ready');
});
test('A 不能跨接 KA234',()=>assert.equal(evaluate([c(13),c(14,1),c(2,2),c(3,3),c(4)]).id,'none'));
test('同花大順不重複計獎',()=>assert.equal(evaluate([8,9,10,11,12]).multiplier,1000));
test('三條3獎勵不誤套葫蘆、四條或其他三條，不受牌序與花色影響',()=>{
 for(let missing=0;missing<4;missing++){
  const hand=[0,1,2,3].filter(s=>s!==missing).map(s=>c(3,s));hand.push(c(8),c(13,1));
  for(let i=0;i<5;i++){hand.push(hand.shift());assert.equal(evaluate(hand).id,'threeThrees');assert.equal(evaluate(hand).multiplier,33);}
 }
 assert.equal(evaluate([c(3),c(3,1),c(3,2),c(8),c(8,1)]).multiplier,10);
 assert.equal(evaluate([c(3),c(3,1),c(3,2),c(3,3),c(8)]).multiplier,40);
 assert.equal(evaluate([c(4),c(4,1),c(4,2),c(8),c(13)]).multiplier,3);
});
test('首次 1000、發牌扣 10、不能重複扣',()=>{let s=deal(freshState());assert.equal(s.credits,990);assert.equal(s.bet,10);assert.deepEqual(deal(s),s);});
test('不足 10 分押剩餘積分，零分不可發牌',()=>{const s={...freshState(),credits:9};const d=deal(s);assert.equal(d.bet,9);assert.equal(d.credits,0);assert.equal(d.phase,'holding');const zero={...s,credits:0};assert.deepEqual(deal(zero),zero);});
test('保留的牌不變、棄牌不再抽到、只換一次',()=>{let s=deal(freshState(),Array.from({length:52},(_,i)=>i));for(const i of [1,2,3,4])s=toggleHold(s,i);const next=draw(s);assert.deepEqual(next.hand,[0,5,6,7,8]);assert.deepEqual(draw(next),next);assert.equal(new Set([...next.hand,...next.deck]).size,48);for(const discarded of [1,2,3,4])assert.ok(!next.hand.includes(discarded)&&!next.deck.includes(discarded));});
test('全部保留皇家同花順，10000 入帳一次',()=>{const hand=[8,9,10,11,12],deck=[...hand,...Array.from({length:52},(_,i)=>i).filter(i=>!hand.includes(i))];let s=deal(freshState(),deck);s=draw({...s,held:[true,true,true,true,true]});assert.equal(s.win,10000);assert.equal(s.credits,990);s=collect(s);assert.equal(s.credits,10990);assert.equal(s.win,0);assert.equal(collect(s).credits,10990);});
test('比倍 A 為小、K 為大、排除 7',()=>{const s={...freshState(),phase:'win',win:30};assert.equal(guess(startDouble(s),'small',c(14)).win,60);assert.equal(guess(startDouble(s),'big',c(13)).win,60);assert.equal(guess(startDouble(s),'small',c(13)).win,0);assert.throws(()=>guess(startDouble(s),'small',c(7)));});
test('比倍最多五次，猜之前可收分',()=>{let s={...freshState(),phase:'win',win:10};for(let i=0;i<5;i++)s=guess(startDouble(s),'big',c(8));assert.equal(s.win,320);assert.equal(startDouble(s).phase,'win');assert.equal(collect(startDouble({...s,doubles:0})).credits,1320);});
test('每日 200 同日不能重領，台灣午夜可再領',()=>{const before=Date.parse('2026-12-16T15:59:59Z'),after=Date.parse('2026-12-16T16:00:00Z');assert.equal(taiwanDate(before),'2026-12-16');assert.equal(taiwanDate(after),'2026-12-17');const s=claimDaily(freshState(),before);assert.equal(s.credits,1200);assert.equal(claimDaily(s,before).credits,1200);assert.equal(claimDaily(s,after).credits,1400);});
test('牌局中不能領每日獎勵',()=>{const s=deal(freshState());assert.equal(claimDaily(s).credits,990);});
test('Firebase 移除空陣列及 null 後仍可讀回',()=>{const s={...freshState()};delete s.hand;delete s.deck;delete s.result;delete s.doubleCard;assert.equal(validSaved(normalizeState(s)),true);assert.equal(validSaved({...s,credits:-1}),false);});
test('洗牌完整、無重複',()=>{for(let i=0;i<100;i++){const deck=shuffledDeck();assert.equal(new Set(deck).size,52);assert.equal(deck.length,52);}});
test('操作合約拒絕非法保牌與未知操作',()=>{assert.throws(()=>reduceAction(freshState(),'setBalance',{credits:99999}));assert.throws(()=>reduceAction(deal(freshState()),'draw',{held:[true]}));});
test('點選不要的牌：預設全保留、再點取消、只換選中牌，也可全換',()=>{
 const deck=Array.from({length:52},(_,i)=>i),initial=deal(freshState(),deck);
 assert.deepEqual(initial.held,Array(5).fill(true));assert.deepEqual(draw(initial).hand,[0,1,2,3,4]);
 const selected=toggleHold(initial,2);assert.deepEqual(draw(selected).hand,[0,1,5,3,4]);
 assert.deepEqual(draw(toggleHold(selected,2)).hand,[0,1,2,3,4]);
 let all=initial;for(let i=0;i<5;i++)all=toggleHold(all,i);assert.deepEqual(draw(all).hand,[5,6,7,8,9]);
});
