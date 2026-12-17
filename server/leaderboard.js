import {leaderboardEntry} from '../dist/leaderboard.js';
// Per-player CAS prevents a delayed older hand from replacing a newer score.
// Only a projection is written here; account balance remains authoritative.
export function publishLeaderboard(store,user,state){
  const entry=leaderboardEntry(user,state);
  if(!Number.isSafeInteger(entry.credits)||entry.credits<0||!Number.isSafeInteger(entry.revision))throw new Error('Invalid ranking state');
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(user.uid),old=snapshot.value;
    if(old&&old.revision>entry.revision)return false;
    if(old&&JSON.stringify(old)===JSON.stringify(entry))return true;
    if(!snapshot.etag)throw new Error('Ranking ETag unavailable');
    if(store.compareAndSet(user.uid,snapshot.etag,entry))return true;
  }
  throw new Error('Ranking update conflict');
}
