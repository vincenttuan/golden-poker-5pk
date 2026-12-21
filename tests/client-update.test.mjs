import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {clientVersion,newerClient} from '../dist/client-update.js';

test('version metadata matches the package and page, no downgrade or foreign target',()=>{
 for(const name of ['../dist/client-release.json','../package.json'])assert.equal(JSON.parse(readFileSync(new URL(name,import.meta.url))).version,clientVersion);
 assert.ok(readFileSync(new URL('../dist/index.html',import.meta.url),'utf8').includes(clientVersion));
 for(const val of [clientVersion,null,'0.9.1','100.1.1BAD','https://example.org','2.9',''])assert.equal(newerClient(val),false);
 assert.ok(newerClient('2.10.0','2.9.9'));
});
test('reload waits for idle and rechecks safety, preserves query and hash, rate limits, no repeat',async()=>{
 const data={},urls=[],button={},label={},events={};
 let now=0,allowed=false,tick,requests=0;
 const ctx={URL,AbortController,setTimeout,clearTimeout,Date:{now:()=>now},window:{addEventListener(){}},navigator:{onLine:true},
  sessionStorage:{getItem:k=>data[k],setItem:(k,v)=>data[k]=v},location:{pathname:'/game/',href:'https://example.org/game/?x=1#abc',replace:url=>urls.push(url)},
  document:{hidden:false,createElement:()=>({setAttribute(){},querySelector:s=>s==='button'?button:label}),addEventListener:(k,f)=>events[k]=f,querySelector:()=>null},
  setInterval:fn=>tick=fn,fetch:async u=>{requests++;assert.equal(u.pathname,'/game/client-release.json');return {ok:true,json:async()=>({version:'99.0.0',autoUpdate:true})};}};
 const js=readFileSync(new URL('../dist/client-update.js',import.meta.url),'utf8').replaceAll('export ','').replaceAll('import.meta.url',"'https://example.org/game/client-update.js'");
 vm.runInNewContext(js,ctx);ctx.mountUpdates({after(){}},()=>allowed);
 await new Promise(r=>setImmediate(r));
 now=65000;tick();button.onclick();assert.equal(urls.length,0);
 allowed=true;events.pointerdown();tick();assert.equal(urls.length,0);
 now+=61000;ctx.document.hidden=true;tick();assert.equal(urls.length,0);
 ctx.document.hidden=false;tick();tick();assert.deepEqual(urls,['https://example.org/game/?x=1&clientVersion=99.0.0#abc']);
 assert.equal(requests,1);
});
