// GitHub Pages 靜態版本資訊。只接受遞增的版本號，不接受遠端網址或程式碼。
export const clientVersion='2.5.5';
export function newerClient(value,current=clientVersion){
 if(typeof value!=='string'||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(value))return false;
 const a=value.split('.').map(Number),b=current.split('.').map(Number);
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
 return false;
}
export function mountUpdates(anchor,safe,canAuto=()=>true){
 const row=document.createElement('div');
 row.className='client-notice';row.hidden=true;row.setAttribute('role','status');
 row.innerHTML='<span></span><button type="button">立即更新</button>';
 anchor.after(row);
 const label=row.querySelector('span'),button=row.querySelector('button');
 const key='7pk-client-reload:'+location.pathname;
 let target='',auto=false,activeAt=Date.now(),nextCheck=0,checking=false;
 const active=()=>activeAt=Date.now();
 for(const event of ['pointerdown','keydown','input','scroll'])document.addEventListener(event,active,{passive:true,capture:true});
 const ready=()=>!document.hidden&&navigator.onLine&&!document.fullscreenElement&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,select,textarea,[contenteditable=true]')&&safe();
 function reload(manual){
  if(!target||!ready()||(!manual&&!canAuto()))return;
  // 快取或 CDN 尚未同步時，避免同一版本反覆重載。
  try{
   if(!manual&&sessionStorage.getItem(key)===target)return;
   sessionStorage.setItem(key,target);
  }catch{if(!manual)return;}
  const url=new URL(location.href);url.searchParams.set('clientVersion',target);location.replace(url.href);
 }
 button.onclick=()=>reload(true);
 function refresh(){
  if(!target||document.hidden)return;
  row.hidden=false;button.disabled=!ready();
  label.textContent='新版 v'+target+' 已推出 · '+(button.disabled?'請先完成牌局、收分':auto&&canAuto()?'閒置 60 秒後自動更新':'可手動更新');
  if(auto&&Date.now()-activeAt>=60000)reload(false);
 }
 async function check(){
  if(checking||document.hidden||!navigator.onLine||Date.now()<nextCheck)return;
  checking=true;nextCheck=Date.now()+300000;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  try{
   const response=await fetch(new URL('./client-release.json',import.meta.url),{cache:'no-store',credentials:'omit',signal:controller.signal});
   if(!response.ok){auto=false;return;}
   const data=await response.json();
   if(!newerClient(data.version)){auto=false;target='';row.hidden=true;return;}
   if(target!==data.version)active();
   target=data.version;auto=data.autoUpdate===true;refresh();
  }catch{auto=false;}finally{clearTimeout(timeout);checking=false;}
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){active();void check();}});
 window.addEventListener('online',check);
 setInterval(()=>{void check();refresh();},10000);
 void check();
 return refresh;
}
