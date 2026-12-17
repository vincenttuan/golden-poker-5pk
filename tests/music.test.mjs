import test from 'node:test';import assert from 'node:assert/strict';import {ArcadeSound} from '../dist/sound.js';
test('music starts on unlock, independently mutes, and clears scheduled voices when hidden',async t=>{
  const timers=new Map(),voices=[];let id=0;
  const param={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  class Context{state='running';currentTime=0;destination={};createGain(){return {gain:param,connect(){},disconnect(){}};}createOscillator(){const osc={frequency:param,connect(){},disconnect(){},start(at){this.started=at;},stop(at){if(at===undefined){this.cancelled=true;this.onended?.();}}};voices.push(osc);return osc;}}
  t.mock.method(globalThis,'setInterval',fn=>{timers.set(++id,fn);return id;});t.mock.method(globalThis,'clearInterval',n=>timers.delete(n));
  globalThis.window={AudioContext:Context};globalThis.document={hidden:false};t.after(()=>{delete globalThis.window;delete globalThis.document;});
  const sound=new ArcadeSound();sound.syncMusic();assert.equal(timers.size,0);
  sound.enabled=false;await sound.unlock();assert.equal(sound.musicStatus,'playing');assert.ok(voices.length>0);assert.equal(timers.size,1);
  await sound.unlock();sound.syncMusic();assert.equal(timers.size,1);
  sound.context.currentTime=100;timers.values().next().value();assert.ok(voices.length<10,'resuming cannot schedule a backlog');
  document.hidden=true;sound.syncMusic();assert.equal(sound.musicStatus,'paused');assert.equal(timers.size,0);assert.equal(sound.musicVoices.size,0);assert.ok(voices.every(v=>v.cancelled));
  document.hidden=false;sound.syncMusic();assert.equal(sound.musicStatus,'playing');
  sound.musicEnabled=false;sound.syncMusic();assert.equal(sound.musicStatus,'off');assert.equal(timers.size,0);
  sound.enabled=true;const before=voices.length;sound.play('button');assert.equal(voices.length,before+1);
});
