// Compare RTDB values structurally: null/empty nodes disappear, object order
// carries no meaning, and array children may be returned as numeric keys.
export function sameProjection(a,b){
  const normalize=value=>{
    if(value===null||value===undefined)return null;
    if(typeof value!=='object')return value;
    const entries=Object.keys(value).sort().map(k=>[k,normalize(value[k])]).filter(([,v])=>v!==null);
    return entries.length?Object.fromEntries(entries):null;
  };
  return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}
