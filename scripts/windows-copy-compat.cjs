// Packaging-only workaround: this Windows host crashes in Node's native cpSync.
// Preserve Sites' existing source/archive validation. Copy regular files with
// copyFileSync instead; refuse symbolic links and special files.
const fs=require('node:fs');const path=require('node:path');
fs.cpSync=function copyRegular(source,destination,options={}){
  if(options.filter&&!options.filter(source,destination))return;
  const st=fs.lstatSync(source);
  if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile()))throw new Error('Packaging refuses non-regular files');
  if(st.isDirectory()){
    if(!options.recursive)throw new Error('Directory copy requires recursive');
    fs.mkdirSync(destination,{recursive:true});
    for(const entry of fs.readdirSync(source))copyRegular(path.join(source,entry),path.join(destination,entry),options);
  }else{
    if(options.force===false&&fs.existsSync(destination)){if(options.errorOnExist)throw new Error('Destination exists');return;}
    fs.mkdirSync(path.dirname(destination),{recursive:true});
    fs.copyFileSync(source,destination);
    if(options.preserveTimestamps)fs.utimesSync(destination,st.atime,st.mtime);
  }
};
require('node:module').syncBuiltinESMExports();
