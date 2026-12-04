import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {cutoff,dayAdd,today,validDate} from '../lib/prices.mjs';
import {collectFeed} from './sports-cards-feed.mjs';
import {collectCompSniper} from './compsniper-cards.mjs';
import {exportPage} from './export-demo.mjs';

const expectedPath=(date,team)=>'data/'+date+'-'+team+'.json';
const playerLabel=card=>card.player+(card.playerZh?' · '+card.playerZh:'');
const compareCards=(a,b)=>b.releaseDate.localeCompare(a.releaseDate)||a.player.localeCompare(b.player)||a.id.localeCompare(b.id);
function group(cards,key){
  const groups=new Map();
  for(const card of cards){
    const label=card[key];
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label).push(card);
  }
  return groups;
}

async function publishCatalog(output){
  const source=new URL('../catalog/',import.meta.url);
  const files=['index.html','catalog.css','catalog.js','cards.json'];
  const contents=await Promise.all(files.map(file=>readFile(new URL(file,source))));
  const hash=createHash('sha256');
  for(const content of contents)hash.update(content);
  const version=hash.digest('hex').slice(0,12);
  const html=contents[0].toString('utf8')
    .replace('href="catalog.css"','href="catalog.css?v='+version+'"')
    .replace('src="catalog.js"','src="catalog.js?v='+version+'"');
  const directory=join(output,'catalog');
  await mkdir(directory);
  await Promise.all([writeFile(join(directory,files[0]),html),
    ...files.slice(1).map((file,index)=>writeFile(join(directory,file),contents[index+1]))]);
}
export function snapshot(cards,date,previous,source='sportscardspro') {
  const dates=Array.from({length:8},(_,index)=>dayAdd(date,index-7));
  const previousDayIndex=new Map(previous?.index.dates.map((day,index)=>[day,index]));
  const previousCards=new Map(previous?.segments.flatMap(segment=>segment.cards.map(card=>[card.id,card])));
  const ordered=cards.map(({prices,salesByDay,...card})=>{
    if(source==='compsniper'){
      const buckets=dates.map(day=>salesByDay[day]??[[0,0],[0,0],[0,0]]);
      return {...card,history:buckets.map(grades=>grades.map(([sum,n])=>n?sum/n:null)),
        tradeCounts:buckets.map(grades=>grades.map(([,n])=>n))};
    }
    const existing=previousCards.get(card.id);
    const history=dates.map(day=>day===date?prices:existing?.history[previousDayIndex.get(day)]??null);
    return {...card,history};
  }).sort(compareCards);
  const segments=[];
  const groups=[];
  for(const [team,members] of group(ordered,'team')){
    const products=Array.from(group(members,'productId'),([id,items])=>({
      id,name:items[0].product,players:Array.from(new Map(items.map(card=>[card.playerId,playerLabel(card)])))
    }));
    groups.push({team,teamName:members[0].teamName,path:expectedPath(date,team),count:members.length,products});
    segments.push({date,team,cards:members});
  }
  const productCount=new Set(ordered.map(card=>card.productId)).size;
  return {index:{schema:1,source,asOf:date,dates,groups,featured:ordered.slice(0,16),
    summary:{products:productCount,teams:groups.length,cards:ordered.length}},segments};
}
export async function previousRelease(url,read=fetch) {
  const base=new URL(url.endsWith('/')?url:url+'/');
  if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw new Error('Invalid public Pages base URL');
  const fetchPage=path=>{
    const target=new URL(path,base);
    target.searchParams.set('courtside_run',String(Date.now()));
    return read(target,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{'Cache-Control':'no-cache'}});
  };
  const manifest=await fetchPage('data/index.json');
  if(manifest.status===404){
    const homepage=await fetchPage('');
    if(!homepage.ok)throw new Error('Cannot verify the previously published site');
    const html=await homepage.text();
    if(html.includes('name="courtside-live-data"')||!html.includes('Courtside 球星卡行情')){
      throw new Error('Published snapshot index is missing; its history has been preserved on the existing deployment');
    }
    return null;
  }
  if(!manifest.ok)throw new Error('Live snapshot index returned HTTP '+manifest.status);
  const index=await manifest.json();
  if(index.schema!==1||!validDate(index.asOf)||!Array.isArray(index.dates)||
    index.dates.length!==8||index.dates.some((date,i)=>date!==dayAdd(index.asOf,i-7))||
    !Array.isArray(index.groups)||!index.groups.length||!Array.isArray(index.featured)||!index.summary){
    throw new Error('Published snapshot index is invalid');
  }
  const teams=new Set();
  for(const info of index.groups){
    if(!/^[A-Z]{2,4}$/.test(info.team)||teams.has(info.team)||info.path!==expectedPath(index.asOf,info.team)){
      throw new Error('Published snapshot contains an invalid data path');
    }
    teams.add(info.team);
  }
  const segments=[];
  for(let offset=0;offset<index.groups.length;offset+=6){
    const part=await Promise.all(index.groups.slice(offset,offset+6).map(async info=>{
      const response=await fetchPage(info.path);
      if(!response.ok)throw new Error('Published team history returned HTTP '+response.status);
      const team=await response.json();
      if(team.team!==info.team||team.date!==index.asOf||!Array.isArray(team.cards)||team.cards.length!==info.count||
         team.cards.some(card=>!Array.isArray(card.history)||card.history.length!==8)){
        throw new Error('Published team history does not match its snapshot index');
      }
      return team;
    }));
    segments.push(...part);
  }
  if(segments.reduce((sum,segment)=>sum+segment.cards.length,0)!==index.summary.cards)throw new Error('Published snapshot card count does not match');
  return {index,segments};
}
export async function buildPages({output,enabled,collect,url,token,baseUrl,date=today(),read=fetch,
  source='sportscardspro',key,limit,search,refresh=false}){
  let dataset=null;
  if(enabled){
    if(collect&&source==='sportscardspro'&&!url)throw new Error('Set the SCP_FEED_URL repository secret before collecting prices');
    dataset=await previousRelease(baseUrl,read);
    const sameSource=(dataset?.index.source??'sportscardspro')===source;
    if(collect&&(refresh||!sameSource||dataset?.index.asOf!==date)){
      if(dataset?.index.asOf>date)throw new Error('Published snapshot is newer than the collection date');
      const data=source==='compsniper'?await collectCompSniper({date,key,limit,read,search}):await collectFeed({url,token,date,read});
      dataset=snapshot(data.cards,date,sameSource?dataset:null,source);
      console.log('Snapshot '+date+': '+dataset.index.summary.cards+' cards, '+dataset.index.summary.products+
        ' products'+(data.tracked?' ('+data.tracked+' tracked)' :'')+'.');
    }
  }
  await mkdir(output,{recursive:true});
  if((await readdir(output)).length)throw new Error('Use an empty output directory for the Pages build');
  await exportPage(join(output,'index.html'),{live:!!dataset,catalog:true});
  await publishCatalog(output);
  await writeFile(join(output,'.nojekyll'),'');
  if(!dataset)return {mode:'demo'};
  await mkdir(join(output,'data'));
  const write=(path,value)=>writeFile(join(output,path),JSON.stringify(value));
  await write('data/index.json',dataset.index);
  for(const team of dataset.segments)await write(expectedPath(dataset.index.asOf,team.team),team);
  return {mode:'live',source:dataset.index.source??'sportscardspro',date:dataset.index.asOf,...dataset.index.summary,
    from:cutoff(dataset.index.asOf)};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const env=process.env;
  const source=env.COURTSIDE_PRICE_SOURCE||'compsniper';
  const scpEnabled=env.SCP_REPUBLICATION_ALLOWED==='true';
  const key=env.COMPSNIPER_API_KEY;
  const collect=env.COLLECT_DAILY==='true';
  const options={output:resolve(process.argv[2]||'_site'),enabled:source==='compsniper'||(source==='sportscardspro'&&scpEnabled),
    source,collect,url:env.SCP_FEED_URL,token:env.SCP_FEED_TOKEN,baseUrl:env.COURTSIDE_PAGES_URL,
    key,limit:env.COMPSNIPER_DAILY_CARDS?Number(env.COMPSNIPER_DAILY_CARDS):3,refresh:env.REFRESH_DAILY==='true'};
  try{
    if(!['compsniper','sportscardspro','demo'].includes(source))throw new Error('Unknown COURTSIDE_PRICE_SOURCE');
    const ready=source==='compsniper'?!!key:source==='sportscardspro'&&scpEnabled&&!!env.SCP_FEED_URL;
    const {appendFile}=await import('node:fs/promises');
    if(collect&&!ready&&env.GITHUB_EVENT_NAME==='schedule'){
      console.log('Scheduled collection skipped: price source is not configured');
      if(env.GITHUB_OUTPUT)await appendFile(env.GITHUB_OUTPUT,'skip=true\n');
    }else{
      if(collect&&!ready)throw new Error(source==='compsniper'?'Set COMPSNIPER_API_KEY in Actions Secrets before collecting':
        'Enable the selected live price source before collecting');
      const result=await buildPages(options);
      console.log(JSON.stringify(result));
      if(env.GITHUB_STEP_SUMMARY){
        const summary=result.mode==='live'?result.source+' snapshot '+result.date+' · '+result.products+' products · '+result.cards+' cards':
          'Demo prices · no sold data published';
        await appendFile(env.GITHUB_STEP_SUMMARY,'### Courtside\n\n'+summary+'\n');
      }
    }
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
