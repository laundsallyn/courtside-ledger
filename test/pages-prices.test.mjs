import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {buildPages} from '../scripts/build-pages.mjs';
import {collectFeed} from '../scripts/sports-cards-feed.mjs';
import {createStaticMarket} from '../lib/static-market.mjs';

const feed='https://provider.example/manifest';
const site='https://example.github.io/courtside/';
const demoHome='<title>Courtside 球星卡行情</title>';
const first='2026-12-01';
const current='2026-12-03';
const card=(id,team,value,overrides={})=>({
  id,productId:'chrome',product:'2025–26 Topps Chrome',releaseDate:'2025-12-18',team,
  playerId:'player-'+id,player:'Test Player '+id,playerZh:'测试球员',name:'Test Player '+id,number:id,
  sourceUrl:'https://www.sportscardspro.com/game/basketball-cards-topps/test-'+id+'?tracking=demo',
  prices:{raw:value,grade9:null,psa10:value*4},...overrides
});
const full=(date,cards)=>({date,currency:'USD',complete:true,cardCount:cards.length,cards});
function reader(root,manifest){
  return async (input,options)=>{
    const url=new URL(input);
    if(url.origin==='https://provider.example'){
      assert.equal(options.headers.Authorization,'Bearer sample-token');
      return Response.json(manifest);
    }
    assert.equal(url.origin,'https://example.github.io');
    assert.equal(options?.headers?.Authorization,undefined);
    const path=url.pathname.slice('/courtside/'.length);
    if(!root)return path ? new Response(null,{status:404}) : new Response(demoHome);
    try{
      return new Response(await readFile(join(root,path||'index.html'),'utf8'));
    }catch(error){
      if(error.code==='ENOENT')return new Response(null,{status:404});
      throw error;
    }
  };
}
test('builds and reads live Pages prices without shifting dates or leaking the feed credential',async t=>{
  const root=await mkdtemp(join(tmpdir(),'courtside-pages-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const folderA=join(root,'day-one');
  const folderB=join(root,'day-three');
  const settings={enabled:true,collect:true,url:feed,token:'sample-token',baseUrl:site};
  await buildPages({...settings,output:folderA,date:first,read:reader(null,full(first,[card('1','LAL',1000)]))});
  const rows=[card('1','LAL',2000),card('2','DAL',3200),card('9','LAL',100,{releaseDate:'2022-12-01'})];
  const result=await buildPages({...settings,output:folderB,date:current,read:reader(folderA,full(current,rows))});
  assert.equal(result.cards,2);
  const index=await readFile(join(folderB,'data/index.json'),'utf8');
  const html=await readFile(join(folderB,'index.html'),'utf8');
  assert.ok(html.includes('courtside-live-data'));
  assert.ok(!index.includes('sample-token')&&!html.includes('provider.example'));
  assert.ok(!index.includes('tracking=demo'));
  new vm.Script(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);
  const market=createStaticMarket({baseUrl:site,read:reader(folderB),now:()=>current});
  const response=await market('/api/cards?team=LAL&grade=psa10&sort=price');
  const page=await response.json();
  assert.deepEqual(page.cards.map(c=>[c.price,c.avg,c.change,c.days]),[[8000,6000,null,2]]);
  const detail=await (await market('/api/cards/1?grade=psa10')).json();
  assert.equal(detail.history.find(item=>item.day===first).price,4000);
  assert.equal(detail.history.find(item=>item.day==='2026-12-02').price,null);
  const nextDay=createStaticMarket({baseUrl:site,read:reader(folderB),now:()=> '2026-12-04'});
  const after=await (await nextDay('/api/cards')).json();
  assert.ok(after.cards.every(item=>item.price===null&&item.change===null));
  const retry=await buildPages({...settings,output:join(root,'retry'),date:current,read:reader(folderB)});
  assert.equal(retry.date,current);
  await assert.rejects(buildPages({...settings,output:join(root,'failed'),date:'2026-12-04',
    read:reader(folderB,full(current,rows))}),/today’s Singapore date/);
});
test('accepts licensed SportsCardsPro CSV and joins audited card metadata by ID',async ()=>{
  const {prices,...metadata}=card('1','LAL',0);
  const manifest={date:current,currency:'USD',complete:true,cardCount:1,csv:'/prices.csv',catalog:'/catalog'};
  const answer=await collectFeed({url:feed,date:current,read:async input=>{
    const path=new URL(input).pathname;
    if(path==='/manifest')return Response.json(manifest);
    if(path==='/catalog')return Response.json({date:current,cards:[metadata]});
    return new Response('\uFEFFid,product-name,loose-price,graded-price,manual-only-price\r\n1,"Player \"\"Test\"\", Topps","$1,234.56",,0.00\r\n');
  }});
  assert.deepEqual(answer.cards[0].prices,[123456,null,0]);
  await assert.rejects(collectFeed({url:feed,date:current,read:async()=>Response.json({...manifest,parts:['/chunk']})}),/exactly one/);
  await assert.rejects(collectFeed({url:feed,date:current,read:async()=>Response.json(full(current,[metadata,metadata]))}),/duplicate/);
});
test('demo builds without contacting a price provider and compiles the browser bundle',async t=>{
  const output=await mkdtemp(join(tmpdir(),'courtside-demo-'));
  t.after(()=>rm(output,{recursive:true,force:true}));
  assert.deepEqual(await buildPages({output,enabled:false,read:()=>assert.fail('Unexpected network request')}),{mode:'demo'});
  const html=await readFile(join(output,'index.html'),'utf8');
  assert.ok(!html.includes('name="courtside-live-data"'));
  new vm.Script(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);
});
