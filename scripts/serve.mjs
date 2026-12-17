import http from 'node:http';import {readFile} from 'node:fs/promises';import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../dist');const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const port=Number(process.env.PREVIEW_PORT||5175);
// Development serves the same cloud-only app as GitHub Pages.
http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');let name=decodeURIComponent(url.pathname);
  if(name==='/')name='/index.html';
  const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  const content=await readFile(file);
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(content);
}catch{res.writeHead(404).end('Not found');}}).listen(port,'127.0.0.1',()=>console.log(`Local cloud app: http://localhost:${port}`));
