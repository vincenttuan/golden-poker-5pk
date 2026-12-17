import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {MAX_BET,freshState,nextBet,adjustBet,deal,draw,collect,validSaved} from '../dist/engine.js';
import {initializeRecord,planAction,validateCommand} from '../server/game.js';
const command=(action,revision,payload={})=>({action,revision,payload,requestId:'r-'+randomUUID()});
const deck=Array.from({length:52},(_,i)=>i),held=Array(5).fill(true);
const run=(r,c)=>planAction(r,c,{now:r.updatedAt+1000,deck:()=>deck,card:()=>6}).record;
test('押分按鍵每次加減10；餘額35加到35後減為25',()=>{
 const s={...freshState(),credits:35};let bet=nextBet(s);assert.equal(bet,10);
 bet=adjustBet(s,bet,10);assert.equal(bet,20);bet=adjustBet(s,bet,10);assert.equal(bet,30);
 bet=adjustBet(s,bet,10);assert.equal(bet,35);bet=adjustBet(s,bet,-10);assert.equal(bet,25);
 assert.equal(adjustBet(s,10,-10),10);
});
test('不足額不取整十：50延續剩35，35成為下一局延續值',()=>{
 let s={...freshState(),credits:35,bet:50};assert.equal(nextBet(s),35);
 s=deal(s,deck);assert.equal(s.bet,35);assert.equal(s.credits,0);assert.equal(validSaved(s),true);
 s=draw({...s,held});assert.equal(s.win,3500);assert.equal(s.bet,35);
 s=collect(s);assert.equal(s.credits,3500);assert.equal(nextBet(s),35);
 s=deal(s,deck);assert.equal(s.bet,35);assert.equal(s.credits,3465);
});
test('server stores selected stake; payout and collect use locked round stake',()=>{
 let r=initializeRecord(null,100);r=run(r,command('deal',0,{bet:40}));
 assert.equal(r.public.bet,40);assert.equal(r.game.credits,460);
 assert.throws(()=>run(r,command('deal',1,{bet:100})),{code:'failed-precondition'});
 assert.throws(()=>run(r,command('draw',1,{held,bet:100})),{code:'invalid-argument'});
 r=run(r,command('draw',1,{held}));assert.equal(r.game.win,4000);
 r=run(r,command('collect',2));assert.equal(r.game.credits,4460);
 r=run(r,command('deal',3));assert.equal(r.game.bet,40);assert.equal(r.game.credits,4420);
});
test('server clamps requested stake against authoritative credits; no overdraft',()=>{
 for(const credits of [5,35]){let r=initializeRecord(null,100);r.game.credits=credits;
  r=run(r,command('deal',0,{bet:50}));assert.equal(r.game.bet,credits);assert.equal(r.game.credits,0);assert.equal(r.public.bet,credits);
 }
 const r=initializeRecord(null,100);r.game.credits=0;assert.throws(()=>run(r,command('deal',0,{bet:10})),{code:'failed-precondition'});
});
test('same request/stake retry deducts once; altered stake is not same request',()=>{
 const r=initializeRecord(null,100),c=command('deal',0,{bet:30}),d=run(r,c);
 assert.equal(run(d,c).game.credits,470);
 assert.throws(()=>run(d,{...c,payload:{bet:40}}),{code:'request-reused'});
});
test('invalid stakes rejected; old empty payload and existing 10-point hand compatible',()=>{
 for(const bet of [0,-10,1.5,'20',null,MAX_BET+1])assert.throws(()=>validateCommand(command('deal',0,{bet})),{code:'invalid-argument'});
 let r=initializeRecord(null,100);r=run(r,command('deal',0));assert.equal(r.game.bet,10);
 r=run(r,command('draw',1,{held}));assert.equal(r.game.win,1000);
});
test('large legitimate payout can be collected beyond former one-billion cap',()=>{
 let r=initializeRecord(null,100);r.game.credits=1000000;
 r=run(r,command('deal',0,{bet:1000000}));r=run(r,command('draw',1,{held}));
 for(let i=0;i<5;i++){r=run(r,command('double',r.revision));r=run(r,command('guess',r.revision,{choice:'big'}));}
 r=run(r,command('collect',r.revision));assert.equal(r.game.credits,3200000000);assert.equal(r.game.bet,1000000);
});

test('direct size guess after winning is atomic, replay-safe, and capped at five',()=>{
 let r=run(initializeRecord(null,100),command('deal',0,{bet:20}));
 r=run(r,command('draw',r.revision,{held}));assert.equal(r.game.win,2000);
 const c=command('guess',r.revision,{choice:'big'});r=run(r,c);
 assert.equal(r.game.win,4000);assert.equal(r.game.doubles,1);assert.equal(r.game.phase,'win');
 assert.equal(run(r,c).game.win,4000);
 for(let i=1;i<5;i++)r=run(r,command('guess',r.revision,{choice:'big'}));
 assert.equal(r.game.win,64000);assert.throws(()=>run(r,command('guess',r.revision,{choice:'big'})),{code:'failed-precondition'});
 r=run(r,command('collect',r.revision));assert.equal(r.game.credits,64480);
});

test('direct wrong guess loses only winnings; nonwinning phases reject guessing',()=>{
 let r=initializeRecord(null,100);assert.throws(()=>run(r,command('guess',0,{choice:'big'})),{code:'failed-precondition'});
 r=run(r,command('deal',0,{bet:30}));assert.throws(()=>run(r,command('guess',1,{choice:'big'})),{code:'failed-precondition'});
 r=run(r,command('draw',r.revision,{held}));r=run(r,command('guess',r.revision,{choice:'small'}));
 assert.equal(r.game.win,0);assert.equal(r.game.phase,'ready');assert.equal(r.game.credits,470);assert.equal(r.game.bet,30);
});

test('royal flush pays 1000x on server, five guesses remain safe at maximum stake',()=>{
 const hand=[8,9,10,11,12],royalDeck=[...hand,...deck.filter(c=>!hand.includes(c))];
 for(const bet of [10,20,MAX_BET]){
  let r=initializeRecord(null,100);r.game.credits=bet;
  r=planAction(r,command('deal',0,{bet}),{now:1100,deck:()=>royalDeck}).record;
  r=run(r,command('draw',1,{held}));assert.equal(r.public.win,bet*1000);
  assert.equal(r.public.result.multiplier,1000);
  for(let i=0;i<5;i++)r=run(r,command('guess',r.revision,{choice:'big'}));
  assert.equal(r.game.win,bet*32000);assert.ok(Number.isSafeInteger(r.game.win));
  r=run(r,command('collect',r.revision));assert.equal(r.game.credits,bet*32000);
 }
});
