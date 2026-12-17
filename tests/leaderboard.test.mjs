import test from 'node:test';import assert from 'node:assert/strict';
import {leaderboardEntry,rankLeaderboard} from '../dist/leaderboard.js';
import {publishLeaderboard} from '../server/leaderboard.js';
test('ranking includes zero, competition ties, deterministic boundary and at most 100',()=>{
  const ranked=rankLeaderboard({a:{credits:100},b:{credits:100},c:{credits:0},bad:{credits:-1},bad2:{credits:1.5}});
  assert.deepEqual(ranked.map(r=>[r.uid,r.rank]),[['b',1],['a',1],['c',3]]);
  assert.equal(rankLeaderboard(Object.fromEntries(Array.from({length:150},(_,i)=>['u'+i,{credits:i}]))).length,100);
});
test('public projection only exposes approved fields and no email or untrusted avatar',()=>{
  assert.deepEqual(leaderboardEntry({displayName:'user@example.com',photoURL:'https://evil.test/me',email:'secret'}, {credits:0,revision:2,deck:[1],receipts:{}}),{name:'玩家',photoURL:'',credits:0,revision:2});
  assert.equal(leaderboardEntry({displayName:'王'.repeat(60),photoURL:'https://lh3.googleusercontent.com/a/photo'}, {credits:330,revision:3}).name.length,40);
});
test('late ranking writes cannot replace a newer collected balance, even across a CAS race',()=>{
  let value={credits:990,revision:1},etag=1,writes=0;
  const store={read:()=>({value,etag:String(etag)}),compareAndSet:(_id,expected,next)=>{writes++;value={credits:1320,revision:3};etag++;return false;}};
  assert.equal(publishLeaderboard(store,{uid:'alice',displayName:'Alice'},{credits:990,revision:2}),false);
  assert.equal(value.credits,1320);assert.equal(writes,1);
});
test('ranking retries are bounded; successful repeated projection is idempotent',()=>{
  let value=null,writes=0;const store={read:()=>({value,etag:'1'}),compareAndSet:(_id,_tag,v)=>{writes++;value=v;return true;}};
  const user={uid:'alice',displayName:'Alice'},state={credits:330,revision:2};
  publishLeaderboard(store,user,state);publishLeaderboard(store,user,state);assert.equal(writes,1);
  assert.throws(()=>publishLeaderboard({...store,read:()=>({value:null,etag:'1'}),compareAndSet:()=>{writes++;return false;}},user,state),/conflict/);assert.equal(writes,4);
});
