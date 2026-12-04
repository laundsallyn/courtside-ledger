import {dayAdd,gradeIndex,stats,today} from './prices.mjs';

const searchable=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const comparePairs=(a,b)=>a[1].localeCompare(b[1]);
const defaultOrder=(a,b)=>b.releaseDate.localeCompare(a.releaseDate)||a.player.localeCompare(b.player)||a.id.localeCompare(b.id);

function gradeHistory(card,index,grade){
  return index.dates.map((day,i)=>({day,price:card.history[i]?.[grade]??null}));
}
function marketRow(card,index,grade,date){
  const {history,...entry}=card;
  const points=gradeHistory(card,index,grade);
  const byDay=new Map(points.map(item=>[item.day,item.price]));
  const values=stats(points,date);
  const trend=Array.from({length:7},(_,i)=>byDay.get(dayAdd(date,i-6))??null);
  if(index.source!=='compsniper')return {...entry,...values,trend};
  let count=0;
  let total=0;
  let lastSaleDay=null;
  for(const [i,p] of points.entries()){
    const n=card.tradeCounts[i]?.[grade]??0;
    if(!n||p.day>date)continue;
    lastSaleDay=p.day;
    if(p.day<dayAdd(date,-6))continue;
    count+=n;
    total+=p.price*n;
  }
  return {...entry,...values,avg:count?total/count:null,count,lastSaleDay,trend};
}
function menu(index,product,team){
  const products=new Map();
  const teams=new Map();
  const players=new Map();
  for(const group of index.groups){
    for(const set of group.products){
      products.set(set.id,set.name);
      if(product&&product!==set.id)continue;
      teams.set(group.team,group.teamName);
      if(team&&team!==group.team)continue;
      for(const [id,label] of set.players)players.set(id,label);
    }
  }
  return {products:[...products].sort(comparePairs),teams:[...teams].sort(comparePairs),players:[...players].sort(comparePairs)};
}
function sortQuotes(rows,key) {
  if(key==='name')rows.sort((a,b)=>a.player.localeCompare(b.player)||defaultOrder(a,b));
  else if(['price','avg','change'].includes(key))rows.sort((a,b)=>{
    const left=a[key]??-Infinity;
    const right=b[key]??-Infinity;
    return left===right?defaultOrder(a,b):right-left;
  });
  else rows.sort(defaultOrder);
}
export function createStaticMarket({baseUrl,read=fetch,now=today}) {
  const base=new URL('.',baseUrl);
  const cache=new Map();
  const knownCards=new Map();
  const pageSize=16;
  function readJson(path){
    if(!cache.has(path)){
      const pending=read(new URL(path,base),{cache:'no-cache'}).then(response=>{
        if(!response.ok)throw new Error('Market snapshot returned HTTP '+response.status);
        return response.json();
      }).catch(error=>{
        cache.delete(path);
        throw error;
      });
      cache.set(path,pending);
    }
    return cache.get(path);
  }
  return async function fetchPage(path){
    const url=new URL(path,'https://courtside.invalid');
    const query=url.searchParams;
    const date=now();
    const grade=gradeIndex(query.get('grade'));
    const index=await readJson('data/index.json');
    if(index.schema!==1||!Array.isArray(index.groups)||!Array.isArray(index.featured))throw new Error('Invalid snapshot index');
    if(url.pathname.startsWith('/api/cards/')){
      const id=decodeURIComponent(url.pathname.slice('/api/cards/'.length));
      const card=knownCards.get(id);
      if(!card)return Response.json({error:'未找到卡牌'},{status:404});
      return Response.json({card:marketRow(card,index,grade,date),history:gradeHistory(card,index,grade),mode:'live',today:date,
        source:index.source??'sportscardspro'});
    }
    const product=query.get('product');
    const team=query.get('team');
    const player=query.get('player');
    const q=searchable(query.get('q')?.trim()||'');
    const sort=query.get('sort')||'featured';
    const page=Math.max(1,Math.min(100000,Number.parseInt(query.get('page'),10)||1));
    let cards;
    let total;
    if(!product&&!team&&!player&&!q&&sort==='featured'&&page===1) {
      total=index.summary.cards;
      cards=index.featured.map(card=>{
        knownCards.set(card.id,card);
        return marketRow(card,index,grade,date);
      });
    }else{
      const match=index.groups.filter(group=>(!team||team===group.team)&&
        group.products.some(set=>(!product||product===set.id)&&(!player||set.players.some(([id])=>id===player))));
      const data=await Promise.all(match.map(group=>readJson(group.path)));
      const filtered=data.flatMap(part=>part.cards).filter(card=>
        (!product||product===card.productId)&&(!player||player===card.playerId)&&
        (!q||searchable([card.name,card.product,card.team,card.teamName,card.player,card.playerZh,'#'+card.number].join(' ')).includes(q)));
      const result=filtered.map(card=>marketRow(card,index,grade,date));
      sortQuotes(result,sort);
      total=result.length;
      cards=result.slice((page-1)*pageSize,page*pageSize);
      const selected=new Set(cards.map(card=>card.id));
      for(const card of filtered)if(selected.has(card.id))knownCards.set(card.id,card);
    }
    return Response.json({mode:'live',source:index.source??'sportscardspro',sourceConfigured:true,asOf:index.asOf,today:date,summary:index.summary,
      facets:menu(index,product,team),count:total,page,pageSize,cards});
  };
}
