import {readFile,mkdir,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const sources=await Promise.all(['dist/engine.js','server/game.js','dist/leaderboard.js','server/projection-equality.js','server/leaderboard.js','server/monitor.js','server/apps-script-adapter.js'].map(p=>readFile(new URL(p,root),'utf8')));
await mkdir(new URL('apps-script/',root),{recursive:true});
await writeFile(new URL('apps-script/Code.gs',root),'// Generated; edit server sources, then run node scripts/build-apps-script.mjs\n'+sources.map(s=>s.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')).join('\n'));
