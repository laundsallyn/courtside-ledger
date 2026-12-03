import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const [html,css,client,demo,worker]=await Promise.all([
  read('web/index.html'),read('web/styles.css'),read('web/app.js'),read('lib/demo.mjs'),read('lib/worker.mjs')
]);
const output=process.argv[2];
if (!output) throw new Error('Pass the output HTML path');
const bundled = demo.replace(/^export const /gm,'const ')+
  worker.replace(/^import .*;\n/gm,'').replace('export default {','const localWorker = {').replace(/^export \{.*\};\n?/gm,'')+
  "\nconst fetchDemo = (path, options) => localWorker.fetch(new Request(new URL(path,'https://courtside.local'), options), {});\n"+
  client.replaceAll('await fetch(', 'await fetchDemo(');
const page=html.replace('<link rel="stylesheet" href="/styles.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('<script src="/app.js" type="module"></script>','')
  .replace('href="/" aria-label="Courtside 首页"','href="#" aria-label="Courtside 首页"')
  .replace('</body>',()=>'<script type="module">\n'+bundled.replace(/<\/script/gi,'<\\/script')+'\n</script>\n</body>');
await writeFile(output,page,'utf8');
