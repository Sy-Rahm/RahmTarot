// Standalone test fixture. It reads the same layouts, prompts and card engine as the web reader.
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=path.dirname(fileURLToPath(import.meta.url));
const pub=path.join(dir,'../../public/');
const img=async n=>'data:image/'+(n.endsWith('.png')?'png':'webp')+';base64,'+(await readFile(pub+n)).toString('base64');
const cards={};
for(let i=0;i<22;i++){
 const n='/cards/m'+String(i).padStart(2,'0')+'.webp';
 cards[n]=await img(n);
}
const result=await build({entryPoints:[dir+'/main.js'],format:'iife',platform:'browser',bundle:true,write:false,minify:true,charset:"utf8",define:{CARD_IMAGES:JSON.stringify(cards)}});
let doc=await readFile(dir+'/template.html','utf8');
doc=doc.replace('@@LOGO@@',await img('art/mark.png')).replace('@@SCRIPT@@',()=>result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
await writeFile(process.argv[2]||'RahmTarot-Major.html',doc);
