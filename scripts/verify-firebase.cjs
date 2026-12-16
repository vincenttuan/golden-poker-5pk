// Uses existing Firebase CLI authentication in memory; never prints credentials.
const root='C:/Users/User/AppData/Local/npm-cache/_npx/ba4f1959e38407b5/node_modules/firebase-tools/lib';
async function main(){
 const auth=require(root+'/auth.js'),{requireAuth}=require(root+'/requireAuth.js'),{Client}=require(root+'/apiv2.js');
 const account=auth.getGlobalDefaultAccount();await requireAuth({...account,project:'golden-5pk-vincenttuan',nonInteractive:true});
 const identity=new Client({urlPrefix:'https://identitytoolkit.googleapis.com',apiVersion:'admin/v2'});
 const config=(await identity.get('projects/golden-5pk-vincenttuan/config')).body;
 const provider=(await identity.get('projects/golden-5pk-vincenttuan/defaultSupportedIdpConfigs/google.com')).body;
 console.log(JSON.stringify({project:'golden-5pk-vincenttuan',googleEnabled:provider.enabled,authorizedDomains:config.authorizedDomains}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
