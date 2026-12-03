import {mkdir, readFile, writeFile, cp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = new URL('../', import.meta.url);
const path = name => fileURLToPath(new URL(name,root));
await mkdir(path('dist/server'), {recursive:true});
const assets = {};
for (const file of ['index.html','styles.css','app.js']) assets[file] = await readFile(path('web/'+file),'utf8');
await writeFile(path('dist/server/assets.js'),'export default '+JSON.stringify(assets)+';\n');
for (const file of ['worker.mjs','demo.mjs','prices.mjs','feed-card.mjs']) await cp(path('lib/'+file),path('dist/server/'+(file==='worker.mjs'?'index.js':file)));
