import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { animateCollection, collectionTiming, withCollectionFeedback } from '../dist/collection.js';

// Exercise the actual button handler without booting Firebase or requiring a DOM.
const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
const handler = app.slice(app.indexOf('async function execute('), app.indexOf('function selectDiscard('));
function collect(win) {
  const sounds = [], frames = [];
  const server = {};
  server.promise = new Promise((resolve,reject) => Object.assign(server,{resolve,reject}));
  let now = 1000, frame;
  const env = {
    authPending:false, busy:false, connected:true, state:{win,credits:100,revision:1},
    animationId:0, pendingState:null, masked:new Set(), document:{hidden:false}, reduced:{matches:false},
    AbortController, collectionTiming, withCollectionFeedback,
    animateCollection: options => animateCollection({...options,
      requestFrame:fn=>{frame=fn;return 1;}, cancelFrame:()=>{frame=null;}}),
    performance:{now:()=>now}, service:{execute:()=>server.promise},
    sound:{unlock(){},play:cue=>sounds.push([cue,now-1000])},
    $:()=>({classList:{add(){},remove(){}}}), number:String, render(){},
    renderMeters(){frames.push([env.collectionPreview.win,env.collectionPreview.credits]);},
    errorMessage:String, notify(){},
  };
  const done = runInNewContext(handler+"\nexecute('collect')",env);
  return {done, sounds, frames, server, tick(ms){now=1000+ms; frame?.(ms);}};
}

test('7PK first tick, final five points and late confirmation chime', async () => {
  const c = collect(5);
  await Promise.resolve();
  for(let t=0;t<=480;t+=16)c.tick(t);
  assert.deepEqual(c.frames,[[5,100],[4,101],[3,102],[2,103],[1,104],[0,105]]);
  assert.deepEqual(c.sounds,[['button',0],['count',0],['count',352],['count',416],['count',480]]);
  c.tick(700); c.server.resolve({credits:105,win:0}); await c.done;
  assert.deepEqual(c.sounds.at(-1),['collect',700]);
});

test('7PK waits strictly over 60ms and a rejected collection never chimes', async () => {
  const c = collect(10000);
  await Promise.resolve();
  for(const t of [0,45,60,61])c.tick(t);
  c.server.reject(new Error('conflict')); await c.done;
  c.tick(1000);
  assert.deepEqual(c.sounds,[['button',0],['count',0],['count',61]]);
});
