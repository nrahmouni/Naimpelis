import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
const cwd=process.cwd();
const deps=path.resolve('game-build/dragon-deps');
execFileSync(process.platform==='win32'?'npm.cmd':'npm',['ci','--prefix',deps,'--omit=dev','--ignore-scripts','--no-audit','--no-fund','--legacy-peer-deps'],{stdio:'inherit'});
await build({entryPoints:['public/games/dragon/src/main.js'],bundle:true,format:'iife',target:'es2020',minify:true,outfile:'public/games/dragon/game.js',legalComments:'eof',plugins:[{name:'dragon-pinned-deps',setup(b){b.onResolve({filter:/^(three(?:\/.*)?|postprocessing|simplex-noise|three-mesh-bvh(?:\/.*)?)$/},async a=>{if(a.pluginData?.pinned)return;return b.resolve(a.path,{kind:a.kind,resolveDir:deps,pluginData:{pinned:true}});});}}]});
const noticeDir=path.resolve('public/games/dragon/vendor-notices');await fs.mkdir(noticeDir,{recursive:true});
for(const name of ['three','postprocessing','simplex-noise','three-mesh-bvh']){const dir=path.join(deps,'node_modules',name);for(const file of await fs.readdir(dir)){if(/^licen[cs]e(?:\.|$)/i.test(file))await fs.copyFile(path.join(dir,file),path.join(noticeDir,name+'-'+file));}}
