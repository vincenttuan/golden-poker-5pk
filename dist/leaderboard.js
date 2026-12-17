export function googleAvatar(value){
  return typeof value==='string' && value.length<=2048 && /^https:\/\/[a-z0-9.-]+\.(googleusercontent|ggpht)\.com\//i.test(value) ? value : '';
}
export function leaderboardEntry(user,state){
  const name=String(user.displayName||'').trim().slice(0,40);
  return {name:name&&!name.includes('@')?name:'玩家',photoURL:googleAvatar(user.photoURL),credits:state.credits,revision:state.revision};
}
export function rankLeaderboard(entries){
  let rank=0;
  return Object.entries(entries||{}).filter(([,v])=>v&&Number.isSafeInteger(v.credits)&&v.credits>=0)
    .map(([uid,v])=>({uid,...v})).sort((a,b)=>b.credits-a.credits||(a.uid<b.uid?1:a.uid>b.uid?-1:0))
    .slice(0,100).map((v,i,rows)=>{if(i===0||v.credits!==rows[i-1].credits)rank=i+1;return {...v,rank};});
}
export function setupLeaderboard({document,onVisibility=()=>{}}){
  const $=id=>document.getElementById(id),dialog=$('leaderboardDialog');let uid=null,developer=false,presence=null;const indicators=new Map();
  function paintPresence(){for(const [id,node] of indicators){const sessions=presence?.[id],online=sessions===undefined?null:Object.values(sessions).some(v=>v?.online===true);node.textContent=online===null?'◌ 狀態同步中':online?'● 在線':'○ 離線';node.className='leaderboard-presence'+(online?' is-online':'');}}
  $('leaderboardButton').onclick=()=>{dialog.showModal();onVisibility(true);};
  $('closeLeaderboard').onclick=()=>dialog.close();dialog.addEventListener('close',()=>onVisibility(false));
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  return {
    get open(){return dialog.open;},
    session(user){uid=user?.uid||null;developer=user?.developer===true;presence=null;indicators.clear();$('leaderboardBody').replaceChildren();$('leaderboardStatus').textContent=uid?'排行榜載入中…':'登入 Google 帳號後即可查看排行榜。';},
    presence(next){presence=developer?next:null;paintPresence();},
    update(entries,error=''){
      if(error){$('leaderboardStatus').textContent=error;return;}
      const rows=rankLeaderboard(entries);indicators.clear();$('leaderboardBody').replaceChildren();
      for(const entry of rows){
        const tr=document.createElement('tr');if(entry.uid===uid)tr.className='is-me';
        const rank=document.createElement('td');rank.textContent=entry.rank;
        const player=document.createElement('td'),identity=document.createElement('div');identity.className='leaderboard-player';
        const avatar=googleAvatar(entry.photoURL);if(avatar){const img=document.createElement('img');img.src=avatar;img.alt='';img.width=28;img.height=28;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();identity.append(img);}
        const name=document.createElement('span');name.textContent=String(entry.name||'玩家')+(entry.uid===uid?'（你）':'');const details=document.createElement('div');details.append(name);if(developer){const indicator=document.createElement('small');indicator.title='僅開發者可見；背景分頁仍算在線，斷線判定可能稍有延遲。';details.append(indicator);indicators.set(entry.uid,indicator);}identity.append(details);player.append(identity);
        const credits=document.createElement('td');credits.textContent=entry.credits.toLocaleString('en-US');tr.append(rank,player,credits);$('leaderboardBody').append(tr);
      }
      paintPresence();
      $('leaderboardStatus').textContent=rows.length?`前 ${rows.length} 位玩家 · 同分並列，後續名次跳號 · 0 分也列入排名`:'目前還沒有玩家紀錄。';
    }
  };
}
