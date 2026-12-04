import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const stripModule=source=>source.replace(/^import .*;\r?\n/gm,'')
  .replace(/^export \{.*\};\r?\n?/gm,'')
  .replace(/^export (?=(?:async )?function |const )/gm,'');

export async function exportPage(output,{live=false,catalog=false}={}){
  const [html,css,client,demo,prices,feedCard,worker,market]=await Promise.all([
    read('web/index.html'),read('web/styles.css'),read('web/app.js'),read('lib/demo.mjs'),
    read('lib/prices.mjs'),read('lib/feed-card.mjs'),read('lib/worker.mjs'),read('lib/static-market.mjs')
  ]);
  const adapter=live
    ? [prices,market].map(stripModule).join('\n')+"\nconst fetchMarket = createStaticMarket({baseUrl:location.href});\n"
    : [prices,demo,feedCard,worker.replace('export default {','const localWorker = {')].map(stripModule).join('\n')+
      "\nconst fetchMarket = (path, options) => localWorker.fetch(new Request(new URL(path,'https://courtside.local'), options), {});\n";
  const bundled=adapter+client.replaceAll('await fetch(', 'await fetchMarket(');
  const page=html.replace('<link rel="stylesheet" href="/styles.css">',()=>'<style>\n'+css+'\n</style>')
    .replace('<!-- catalog-navigation -->',catalog?'<a href="./catalog/">Topps 卡册</a>':'')
    .replace('<script src="/app.js" type="module"></script>',live?'<meta name="courtside-live-data" content="1">':'')
    .replace('href="/" aria-label="Courtside 首页"','href="#" aria-label="Courtside 首页"')
    .replace('</body>',()=>'<script type="module">\n'+bundled.replace(/<\/script/gi,'<\\/script')+'\n</script>\n</body>');
  await writeFile(output,page,'utf8');
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  if(!process.argv[2])throw new Error('Pass the output HTML path');
  await exportPage(process.argv[2]);
}
