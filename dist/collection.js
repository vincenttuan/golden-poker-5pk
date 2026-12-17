// Display-only transfer. Cloud confirmation remains authoritative.
export function collectionTiming(amount) {
  const speed=amount<=50?1:amount<=150?2:amount<=300?3:amount<=500?4:5;
  return {speed,duration:amount>0?Math.max(480,Math.min(3200,amount*32/speed)):0};
}

export function animateCollection({amount,credits,onStep,signal,
  requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame}) {
  return new Promise(resolve=>{
    let remaining=amount,frame,started,tailTime,finished=false;
    const {duration}=collectionTiming(amount),tail=Math.min(5,amount),body=amount-tail;
    const bodyDuration=duration-tail*32;
    const finish=()=>{if(finished)return;finished=true;if(frame!==undefined)cancelFrame(frame);signal?.removeEventListener('abort',finish);resolve();};
    if(signal?.aborted){finish();return;}
    onStep({win:remaining,credits});
    if(!remaining){finish();return;}
    signal?.addEventListener('abort',finish,{once:true});
    const tick=time=>{
      if(finished)return;
      started??=time;const elapsed=Math.max(0,time-started);let next=remaining;
      if(elapsed>=duration)next=0;
      else if(body&&tailTime===undefined){
        const transferred=Math.min(body,Math.floor(body*Math.min(1,elapsed/bodyDuration)));
        next=amount-transferred;if(transferred===body)tailTime=time;
      }else{
        tailTime??=started+bodyDuration;
        if(time-tailTime>=32){tailTime=time;next=remaining-1;}
      }
      if(next<remaining){remaining=next;onStep({win:remaining,credits:credits+(amount-remaining)});}
      if(!remaining){finish();return;}frame=requestFrame(tick);
    };
    frame=requestFrame(tick);
  });
}

// Start feedback immediately, wait for both, cancel visual work on rejection.
export async function withCollectionFeedback({confirm,animate,controller=new AbortController(),onWaiting=()=>{}}){
  let confirmed=false;
  const animation=Promise.resolve().then(()=>animate(controller.signal)).then(()=>{if(!confirmed&&!controller.signal.aborted)onWaiting();});
  try{
    const confirmation=Promise.resolve().then(confirm).then(value=>{confirmed=true;return value;});
    const [value]=await Promise.all([confirmation,animation]);return value;
  }catch(error){controller.abort();await animation.catch(()=>{});throw error;}
}
