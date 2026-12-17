// Existing Firebase CLI authentication stays in memory. Only the public service
// endpoint is written; no player records, credentials or rules are changed.
const root='C:/Users/User/AppData/Local/npm-cache/_npx/ba4f1959e38407b5/node_modules/firebase-tools/lib';
async function main(){
 const fs=require('node:fs'),path=require('node:path');
 const deployed=JSON.parse(fs.readFileSync(path.join(__dirname,'../apps-script/deployment.json'),'utf8'));
 if(deployed.projectId!=='golden-5pk-vincenttuan'||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(deployed.url))throw new Error('Wrong project or URL');
 const auth=require(root+'/auth.js'),{requireAuth}=require(root+'/requireAuth.js'),{Client}=require(root+'/apiv2.js');
 await requireAuth({...auth.getGlobalDefaultAccount(),project:deployed.projectId,nonInteractive:true});
 const client=new Client({urlPrefix:'https://golden-5pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app'});
 await client.patch('/serviceStatus.json',{apiUrl:deployed.url});
 console.log(JSON.stringify((await client.get('/serviceStatus.json')).body));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
