import test from 'node:test';
import assert from 'node:assert/strict';
import {createArcadeAuth,ARCADE_GAMES} from '../dist/arcade-auth.js';
import {setupAuthControls} from '../dist/auth-controls.js';

const user=uid=>({uid,providerData:[{providerId:'google.com',uid:'google-person'}]});
function sdk({legacy=null,failTarget=false}={}){
  const apps=[],events=[];
  const appSdk={getApps:()=>apps,initializeApp:(options,name='[DEFAULT]')=>{const a={options,name};apps.push(a);return a;}};
  class GoogleAuthProvider {setCustomParameters(){}static credentialFromResult(){return {accessToken:'memory-only'};}static credential(id,access){assert.equal(id,null);assert.equal(access,'memory-only');return {};}}
  const authSdk={GoogleAuthProvider,browserLocalPersistence:'local',getAuth:a=>a.auth??=( {currentUser:a.name==='[DEFAULT]'?legacy:null,authStateReady:async()=>{},name:a.name}),
    setPersistence:async(a,p)=>events.push(['persist',a.name,p]),updateCurrentUser:async(a,u)=>{events.push(['copy',u.uid]);a.currentUser=u;},
    signOut:async a=>{events.push(['out',a.name]);a.currentUser=null;},
    signInWithPopup:a=>{events.push(['popup',a.name]);a.currentUser=user('existing-'+a.name);return Promise.resolve({user:a.currentUser});},
    signInWithCredential:async a=>{if(failTarget&&a.name==='golden-poker-5pk')throw Error('offline');a.currentUser=user('existing-'+a.name);return {user:a.currentUser};},
    onAuthStateChanged:(a,fn)=>{fn(a.currentUser);return()=>{};}};
  return {appSdk,authSdk,events};
}
test('legacy session keeps UID, clears old slot only after copy; every app persists locally',async()=>{
 const m=sdk({legacy:user('old-score-owner')});const a=await createArcadeAuth({...m,gameId:'golden-poker-5pk',migrateLegacyDefault:true});
 assert.equal(a.auth.currentUser.uid,'old-score-owner');assert.equal(a.app.name,'golden-poker-5pk');
 assert.equal(m.events.filter(e=>e[0]==='persist').length,3);
 assert.ok(m.events.findIndex(e=>e[0]==='copy')<m.events.findIndex(e=>e[0]==='out'));
 assert.equal(m.appSdk.getApps().find(a=>a.name==='[DEFAULT]').auth.currentUser,null);
});
test('popup starts synchronously, projects keep distinct UIDs and all sign out',async()=>{
 const m=sdk();const a=await createArcadeAuth({...m,gameId:'golden-poker-5pk'});
 const pending=a.signIn();assert.deepEqual(m.events.at(-1),['popup','small-mary']);const result=await pending;
 assert.equal(result.user,a.auth.currentUser);assert.equal(result.user.uid,'existing-golden-poker-5pk');
 assert.equal(new Set(a.sessions().map(s=>s.user.uid)).size,3);assert.ok(a.sessions().every(s=>s.googleSubject==='google-person'));
 await a.signOutAll();assert.ok(a.sessions().every(s=>!s.user));assert.equal(a.app.options.projectId,ARCADE_GAMES[1].config.projectId);
});
test('partial login rejects with affected game and never reports ready',async()=>{
 const statuses=[];const a=await createArcadeAuth({...sdk({failTarget:true}),gameId:'golden-poker-5pk',onSyncStatus:s=>statuses.push(s.status)});
 await assert.rejects(a.signIn(),e=>e.code==='arcade/partial-sync'&&e.message.includes('5PK'));
 assert.ok(!statuses.includes('ready'));assert.equal(statuses.at(-1),'partial');
});
function ui(){
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{open:false,disabled:false,textContent:'',showModal(){this.open=true;},close(){this.open=false;},addEventListener(){}});return nodes.get(id);};
 let finish,reject,calls=0;const notices=[];
 const arcade={auth:{currentUser:null},sessions:()=>[],watch:()=>{},signIn:()=>{calls++;return new Promise((yes,no)=>{finish=yes;reject=no;});},signOutAll:async()=>{}};
 const controls=setupAuthControls({arcade,$,isBusy:()=>false,onPending:()=>{},notify:(...a)=>notices.push(a),errorMessage:e=>e.message,beforeLogout:()=>{}});
 return {$,arcade,controls,notices,get calls(){return calls;},finish:()=>finish(),reject:()=>reject(Error('7PK 尚未完成登入，請回大廳重試。'))};
}
test('UI stays open after primary login until all games complete and blocks duplicate clicks',async()=>{
 const u=ui();const promise=u.$('welcomeLogin').onclick();assert.equal(u.calls,1);u.$('welcomeLogin').onclick();assert.equal(u.calls,1);
 u.arcade.auth.currentUser=user('5');u.controls.onUser(u.arcade.auth.currentUser);assert.equal(u.$('loginDialog').open,true);
 u.finish();await promise;assert.equal(u.$('loginDialog').open,false);assert.equal(u.$('welcomeLogin').disabled,false);
});
test('direct entry waits for auth, signed-out users see dialog without popup, existing users do not',()=>{
 const u=ui();assert.equal(u.$('loginDialog').open,false);assert.equal(u.calls,0);
 u.controls.onUser(null);assert.equal(u.$('loginDialog').open,true);assert.equal(u.calls,0);
 u.arcade.auth.currentUser=user('5');u.controls.onUser(u.arcade.auth.currentUser);assert.equal(u.$('loginDialog').open,false);
 const existing=ui();existing.arcade.auth.currentUser=user('5');existing.controls.onUser(existing.arcade.auth.currentUser);
 assert.equal(existing.$('loginDialog').open,false);assert.equal(existing.calls,0);
 u.arcade.auth.currentUser=null;u.controls.onUser(null);assert.equal(u.$('loginDialog').open,true);assert.equal(u.calls,0);
});
test('UI preserves partial failure message and allows retry for already signed-in player',async()=>{
 const u=ui();const promise=u.$('welcomeLogin').onclick();u.arcade.auth.currentUser=user('5');u.controls.onUser(u.arcade.auth.currentUser);
 u.reject();await promise;assert.equal(u.$('loginDialog').open,true);assert.match(u.$('loginStatus').textContent,/7PK 尚未完成/);
 const retry=u.$('welcomeLogin').onclick();assert.equal(u.calls,2);u.finish();await retry;
});
