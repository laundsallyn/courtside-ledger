import test from 'node:test';
import assert from 'node:assert/strict';
import {searchSold} from '../scripts/compsniper-api.mjs';
import {collectCompSniper,dailySales,matchCard,pilotCatalog} from '../scripts/compsniper-cards.mjs';
import {snapshot} from '../scripts/build-pages.mjs';
import {createStaticMarket} from '../lib/static-market.mjs';

const date='2026-12-04';
const card=pilotCatalog(date)[0];
const title='2025-26 Topps Chrome Cooper Flagg #251 RayWave Refractor';
function listing(itemId,fields={}){
  return {itemId,title,endedAt:date,listingType:'sold',soldCurrency:'USD',soldPrice:'120.00',bestOfferAccepted:false,...fields};
}
test('CompSniper retries Retry-After and stops immediately on exhausted quota',async()=>{
  let attempts=0;
  const waits=[];
  const data=await searchSold('nintendo switch oled',{key:'sample-only',sleep:async ms=>waits.push(ms),
    read:async(url,options)=>{
      assert.equal(url.origin,'https://api.compsniper.com');
      assert.equal(url.searchParams.get('sold'),'true');
      assert.equal(options.headers.Authorization,'Bearer sample-only');
      attempts++;
      return attempts===1?Response.json({code:'rate_limited'},{status:429,headers:{'Retry-After':'2'}}):
        Response.json({items:[],summary:{median:150,count:9}});
    }});
  assert.equal(data.summary.count,9);
  assert.equal(waits.length,1);
  assert.ok(waits[0]>=2000);
  await assert.rejects(searchSold('keyword',{key:'sample-only',sleep:()=>assert.fail('quota must not retry'),
    read:async()=>Response.json({code:'quota_exceeded'},{status:429})}),/quota exhausted/);
  await assert.rejects(searchSold('keyword',{key:'sample-only',sleep:()=>assert.fail('400 must not retry'),
    read:async()=>Response.json({code:'invalid_params'},{status:400})}),/HTTP 400/);
});
test('matches card version and PSA grades, excludes unknown offers, deduplicates sold listings',()=>{
  const valid=listing('1',{title:title+' PSA10 GEM MT',bestOfferAccepted:true,acceptedOfferPriceStatus:'found',
    acceptedOfferPrice:'100.00',soldPrice:'160.00'});
  assert.deepEqual(matchCard(valid,card),{id:'1',day:date,grade:2,cents:10000});
  assert.deepEqual(matchCard(listing('null-marker',{bestOfferAccepted:null}),card),
    {id:'null-marker',day:date,grade:0,cents:12000});
  const misses=[
    {...valid,acceptedOfferPriceStatus:'pending'}, {...valid,listingType:'active'},
    listing('2',{title:title+' Gold PSA 10'}), listing('2',{title:title+' PSA 10?'}),
    listing('2',{title:title+' BGS 10'}), listing('2',{title:title+' card lot'}),
    listing('2',{title:title.replace('251','151')}), listing('2',{title:title.replace('2025-26','2023-24')}),
    listing('2',{title:title.replace('RayWave','X-Fractor')})
  ];
  assert.ok(misses.every(row=>matchCard(row,card)===null));
  const days=dailySales([valid,valid,listing('3',{title:title+' PSA 9'}),listing('4'),...misses],card,date);
  assert.deepEqual(days[date],[[12000,1],[12000,1],[10000,1]]);
  const xCard=pilotCatalog(date).find(entry=>entry.parallel==='X-Fractor');
  assert.ok(matchCard(listing('x',{title:'2025-26 Topps Chrome Dylan Harper #252 X-Fractor PSA 10'}),xCard));
});
test('publishes aggregate prices with a transaction-weighted average and labels untracked cards',async()=>{
  const prices=[
    listing('one',{soldPrice:'120.00'}),listing('two',{soldPrice:'180.00'}),
    listing('three',{endedAt:'2026-12-03',soldPrice:'300.00'})
  ];
  let searches=0;
  const {cards}=await collectCompSniper({date,limit:1,key:'unused',
    search:async(keyword,options)=>{
      searches++;
      assert.match(keyword,/Cooper Flagg/);
      assert.equal(options.filters.bestOfferPrice,'true');
      return {items:prices};
    }});
  assert.equal(searches,1);
  const result=snapshot(cards,date,null,'compsniper');
  const market=createStaticMarket({baseUrl:'https://example.com/',now:()=>date,read:async url=>{
    if(url.pathname==='/data/index.json')return Response.json(result.index);
    return Response.json(result.segments.find(part=>url.pathname.endsWith('-'+part.team+'.json')));
  }});
  const page=await (await market('/api/cards?team=DAL')).json();
  assert.equal(page.source,'compsniper');
  const actual=page.cards.find(item=>item.id===card.id);
  assert.equal(actual.price,15000);
  assert.equal(actual.avg,20000);
  assert.equal(actual.change,-50);
  assert.equal(actual.count,3);
  assert.ok(page.cards.some(item=>item.tracked===false&&item.price===null));
  const publicData=JSON.stringify(result);
  assert.ok(!publicData.includes('one')&&!publicData.includes('itemId')&&!publicData.includes('salesByDay'));
});
