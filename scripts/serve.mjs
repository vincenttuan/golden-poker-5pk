import http from 'node:http';import {readFile} from 'node:fs/promises';import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../dist');const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const port=Number(process.env.PREVIEW_PORT||5175);
http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');let name=decodeURIComponent(url.pathname);
  // Local-only synthetic awards use the real app and animation, never Firebase.
  if(name==='/__collection-service'){
    const amount=Math.max(1,Math.min(1e6,Number(url.searchParams.get('amount'))||1000));
    const lag=Math.max(0,Math.min(10000,Number(url.searchParams.get('lag'))||0));
    const reject=url.searchParams.get('reject')==='1';
    const source=`import {LocalPreviewService as Base} from '/game-service.js';export class LocalPreviewService extends Base{constructor(){super();this.state={...this.state,phase:'win',hand:[8,9,10,11,12],win:${amount},result:{id:'royal',name:'動畫測試',multiplier:1000}};}async execute(action,payload,revision){await new Promise(r=>setTimeout(r,${lag}));if(${reject})throw new Error('測試：收分未確認，分數未變更');return super.execute(action,payload,revision);}}`;
    res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'}).end(source);return;
  }
  const collection=name==='/__collection',preview=name==='/__preview'||collection;
  if(name==='/'||preview)name='/index.html';
  const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  let content=await readFile(file);
  if(preview){
    let html=content.toString().replace('<html lang="zh-Hant">','<html lang="zh-Hant" data-local-preview="true">');
    if(collection){
      const app=await readFile(path.join(root,'app.js'),'utf8');const service=app.match(/import\('\.\/(game-service\.js[^']*)'\)/)[1];
      const map={imports:{['./'+service]:'/__collection-service'+url.search}};
      html=html.replace('</head>',`<script type="importmap">${JSON.stringify(map).replaceAll('<','\\u003c')}</script></head>`);
    }
    content=Buffer.from(html);
  }
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(content);
}catch{res.writeHead(404).end('Not found');}}).listen(port,'127.0.0.1',()=>console.log(`Local: http://127.0.0.1:${port}`));
