export function isDeveloper(user){return user?.email==='vincenttuan@gmail.com'&&user.emailVerified===true&&user.providerData?.some(p=>p.providerId==='google.com')===true;}

// Presence is connection telemetry only; never a source of game authority.
export function createPresence(api,db,uid){
  let closed=false,generation=0,active=null;
  async function cleanup(slot){
    if(!slot)return;
    try{await api.set(slot.ref,{session:slot.session,online:false});await slot.disconnect.cancel();}catch{/* A newer session is protected by server rules. */}
  }
  const stop=api.onValue(api.ref(db,'.info/connected'),async snapshot=>{
    const token=++generation;if(closed||snapshot.val()!==true)return;
    try{
      const slots=(await api.get(api.ref(db,'presence/'+uid))).val()||{};
      for(let i=0;i<8;i++){
        if(closed||token!==generation)return;if(slots[i]?.online===true)continue;
        const ref=api.ref(db,`presence/${uid}/${i}`),session=crypto.randomUUID(),slot={ref,session,disconnect:api.onDisconnect(ref)};
        // The offline marker carries its session ID. Rules reject a delayed
        // disconnect marker if a different live session has taken this slot.
        await slot.disconnect.set({session,online:false});
        if(closed||token!==generation){await slot.disconnect.cancel();return;}
        const result=await api.runTransaction(ref,old=>old?.online===true?undefined:{session,online:true},{applyLocally:false});
        if(!result.committed){await slot.disconnect.cancel();continue;}
        active=slot;if(closed||token!==generation)await cleanup(slot);return;
      }
    }catch{/* Optional presence never blocks a hand or sign-in. */}
  });
  return {async close(){if(closed)return;closed=true;generation++;stop();await cleanup(active);}};
}

// Subscribe only to the displayed top-100 players, never the entire population.
export function watchPresence(api,db,onUpdate){
  const watches=new Map(),values=Object.create(null);let closed=false;
  const emit=()=>onUpdate({...values});
  return {
    update(entries){
      if(closed)return;const ids=new Set(Object.keys(entries||{}).slice(0,100));
      for(const [uid,watch] of watches)if(!ids.has(uid)){watch.stop?.();watches.delete(uid);delete values[uid];}
      for(const uid of ids)if(!watches.has(uid)){
        const watch={};watches.set(uid,watch);
        watch.stop=api.onValue(api.ref(db,'presence/'+uid),snapshot=>{
          if(closed||watches.get(uid)!==watch)return;values[uid]=snapshot.val()||{};emit();
        },()=>{if(closed||watches.get(uid)!==watch)return;delete values[uid];emit();});
      }
      emit();
    },
    close(){closed=true;for(const watch of watches.values())watch.stop?.();watches.clear();onUpdate(null);}
  };
}
