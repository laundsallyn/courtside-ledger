import {demoCards} from '../lib/demo.mjs';
import {cutoff,dayAdd,validDate} from '../lib/prices.mjs';
import {searchSold} from './compsniper-api.mjs';

const series={
  chrome25:{year:/\b2025\b/,label:'Chrome',required:/\bchrome\b/,excluded:/\b(?:update|sapphire|cosmic|black chrome|chrome black)\b/},
  update25:{year:/\b(?:2025|2026)\b/,label:'Chrome Update',required:/\bchrome\b.*\bupdates?\b/},
  flagship25:{year:/\b2025\b/,label:'Rise to Stardom',required:/\brise to stardom\b|\brts ?\d+\b/,excluded:/\bchrome\b/},
  flagship26:{year:/\b2026\b/,label:'',required:/\btopps\b/,excluded:/\b(?:chrome|cosmic|hoops|finest|now|holiday|sapphire|stadium|inception|noir|pristine|midnight|definitive|signature|five star|chrome black)\b/},
  chrome23:{year:/\b2023\b/,label:'Chrome',required:/\bchrome\b/,excluded:/\b(?:update|sapphire|cosmic|black chrome|chrome black)\b/}
};
const otherVariant=/\b(?:pink|purple|green|orange|blue|red|gold|yellow|aqua|teal|bronze|black wave|black refractor|white refractor|black border|white border|sepia|magenta|crimson|superfractor|hyper|prism|speckle|shimmer|cracked ice|laser|mojo|lava|starfractor|pulse|sapphire|logofractor|image variation|photo variation|autograph|auto|signed|relic)\b/;
const graders=/\b(?:psa|bgs|sgc|cgc|csg|tag|ace|beckett|ags|gma|hga|degree|rare edition|ksa|bvg)\b/g;
const normalize=input=>input.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const noSingles=/\b(?:lot of|card lot|team lot|complete set|pick your|you pick|choose your|digital card|reprint|custom card|break spot|hobby box|blaster box|booster|mega box|sealed|pack of|empty box|replica|proxy card)\b/;
const rawCatalog=demoCards.map(({price,trend,rank,...card})=>card);
export function pilotCatalog(date){
  return rawCatalog.filter(card=>card.releaseDate>=cutoff(date)&&card.releaseDate<=date).map(card=>{
    const hint=series[card.productId];
    const keyword=[String(hint.year.source.match(/20\d\d/)[0]),'Topps',hint.label,card.player,card.number,
      ['RayWave Refractor','X-Fractor'].includes(card.parallel)?card.parallel.split(' ')[0]:''].join(' ').replace(/\s+/g,' ').trim();
    const params=new URLSearchParams({_nkw:keyword,LH_Sold:'1',LH_Complete:'1'});
    return {...card,id:card.id.replace(/^demo-/,'topps-'),keyword,sourceUrl:'https://www.ebay.com/sch/i.html?'+params};
  });
}
function gradeFromTitle(title,condition){
  title=title.replace(/\b(psa|bgs|sgc|cgc|tag)(?=\d)/g,'$1 ');
  if(/\b(?:candidate|potential|regrade|ready to grade|psa ready|grade worthy)\b/.test(title))return null;
  const mentions=Array.from(title.matchAll(graders));
  if(!mentions.length)return /\b(?:gem mint|gem mt|graded slab|slabbed)\b/.test(title)||
    /^(?:graded|professionally graded)$/i.test(condition?.trim()||'')?null:0;
  if(mentions.length!==1||mentions[0][0]!=='psa')return null;
  const match=/\bpsa\s+(?:gem (?:mt|mint)\s+|mint\s+)?(10|9)(?!\s+(?:0|5|10|9)\b)\b/.exec(title);
  if(!match)return null;
  return match[1]==='9'?1:2;
}
export function matchCard(row,card){
  if(typeof row?.title!=='string'||row.listingType!=='sold'||row.soldCurrency!=='USD'||
    ![true,false,null].includes(row.bestOfferAccepted)||!validDate(row.endedAt)||!row.itemId)return null;
  const title=normalize(row.title);
  const hint=series[card.productId];
  const player=new RegExp('\\b'+normalize(card.player)+'\\b');
  const cardNo=new RegExp('\\b'+normalize(card.number).replace(/ /g,' ?')+'\\b');
  if(!hint.year.test(title)||!hint.required.test(title)||hint.excluded?.test(title)||
    !/\btopps\b/.test(title)||!player.test(title)||!cardNo.test(title)||noSingles.test(title)||otherVariant.test(title))return null;
  const ray=/\bray ?wave\b/.test(title);
  const xfractor=/\bx ?fractor\b/.test(title);
  const refractor=/\brefractor\b/.test(title);
  if((card.parallel==='RayWave Refractor'&&(!ray||xfractor))||
     (card.parallel==='X-Fractor'&&(!xfractor||ray))||
     (card.parallel==='Refractor'&&(!refractor||ray||xfractor||/\b(?:basketball|wave) refractor\b/.test(title)))||
     (card.parallel==='Base'&&(refractor||ray||xfractor||/\b(?:sp|ssp|short print|foil|silver|rainbow|insert)\b/.test(title)))||
     (card.parallel==='Rise to Stardom'&&/\b(?:foil|foilfractor|rainbow)\b/.test(title))||
     (card.parallel==='SP'&&(!/\b(?:sp|short print)\b/.test(title)||/\b(?:ssp|foil|rainbow)\b/.test(title))))return null;
  if(/\b(?:psa|bgs|cgc|sgc)\s*\d+(?:\.\d+)?\s*\?/i.test(row.title))return null;
  const grade=gradeFromTitle(title,row.condition);
  if(grade===null)return null;
  // The API may return null when no accepted-offer marker was observed.
  if(row.bestOfferAccepted===true&&row.acceptedOfferPriceStatus!=='found')return null;
  const amount=row.bestOfferAccepted===true?row.acceptedOfferPrice:row.soldPrice;
  const dollars=typeof amount==='string'&&/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amount)?Number(amount):NaN;
  const cents=Math.round(dollars*100);
  if(!Number.isSafeInteger(cents)||cents<=0)return null;
  return {id:String(row.itemId),day:row.endedAt,grade,cents};
}
export function dailySales(items,card,date){
  const from=dayAdd(date,-7);
  const matches=new Map();
  for(const item of items){
    const result=matchCard(item,card);
    if(result&&result.day>=from&&result.day<=date&&!matches.has(result.id))matches.set(result.id,result);
  }
  const days={};
  for(const row of matches.values()){
    days[row.day]??=[[0,0],[0,0],[0,0]];
    const bucket=days[row.day][row.grade];
    bucket[0]+=row.cents;
    bucket[1]++;
  }
  return days;
}
export async function collectCompSniper({date,key,limit=3,read=fetch,search=searchSold}){
  const catalog=pilotCatalog(date);
  if(!Number.isInteger(limit)||limit<1||limit>rawCatalog.length)throw new Error('Set COMPSNIPER_DAILY_CARDS to a whole number from 1 to '+rawCatalog.length);
  if(!catalog.length)throw new Error('No cards from the pilot catalog are within the three-year release window');
  const selected=Math.min(limit,catalog.length);
  const cards=[];
  for(const [index,{keyword,...card}] of catalog.entries()){
    const tracked=index<selected;
    const results=tracked?await search(keyword,{key,read,filters:{count:'240',sortOrder:'endedRecently',
      soldAfter:dayAdd(date,-7),soldBefore:date,bestOfferPrice:'true',relevance:'false'}}):null;
    const salesByDay=results?dailySales(results.items,card,date):{};
    cards.push({...card,salesByDay,tracked,sampleLimited:results?.hasNextPage===true||results?.items.length===240});
  }
  return {cards,tracked:selected};
}
