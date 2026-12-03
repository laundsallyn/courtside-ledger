import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker, {cutoff, ingest} from '../dist/server/index.js';

const date='2026-12-03';
const card = (id,productId,team,price) => ({
  id,productId,product:'Topps '+productId,team,releaseDate:'2025-12-01',
  playerId:'p',player:'Sample Player',playerZh:'样例球员',name:'Sample Player [Base]',number:'12',
  sourceUrl:'https://www.sportscardspro.com/game/basketball-cards-example/sample-player-12',
  prices:{raw:price,psa10:price===null?null:price*2}
});
function createDb() {
  const database=new DatabaseSync(':memory:');
  database.exec(readFileSync(new URL('../drizzle/0000_prices.sql',import.meta.url),'utf8'));
  return {
    prepare(sql){
      return {bind(...args){
        const statement=database.prepare(sql);
        return {
          first:async()=>statement.get(...args),
          all:async()=>({results:statement.all(...args)}),
          run:async()=>({meta:statement.run(...args)})
        };
      }};
    },
    async batch(operations){
      database.exec('BEGIN');
      try {
        const results=await Promise.all(operations.map(op=>op.run()));
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  };
}
test('saved snapshots remain idempotent and compare the prior calendar date', async t=>{
  const DB=createDb();
  let feed;
  t.mock.method(globalThis,'fetch',async()=>Response.json(feed));
  const env={DB,SCP_FEED_URL:'https://feed.example/cards'};
  const cards=(x,y)=>[card('a','Series A','LAL',x),card('b','Series B','LAL',y)];
  for(const [day,list] of [['2026-11-30',cards(1000,null)],['2026-12-02',cards(2000,null)],[date,cards(2400,4000)]]) {
    feed={date:day,currency:'USD',complete:true,cardCount:list.length,cards:list};
    assert.equal((await ingest(env,day)).state,'saved');
  }
  assert.equal((await ingest(env,date)).state,'already_current');
  const todayRequest = await worker.fetch(new Request('https://site.example/api/cards?team=LAL&player=p&q=%2312&sort=change'),env);
  assert.equal(todayRequest.status,200);
  // The browse query below uses a fixed date independent of when the test runs.
  const {browseLive}=await import('../dist/server/index.js');
  const latest=await DB.prepare('SELECT * FROM snapshots WHERE day=?').bind(date).first();
  const out=await browseLive(DB,{team:'LAL',player:'p',q:'#12',grade:'raw',sort:'change',page:1},date,latest);
  assert.equal(out.count,2);
  assert.equal(out.cards[0].id,'a');
  assert.equal(out.cards[0].price,2400);
  assert.equal(out.cards[0].avg,1800);
  assert.ok(Math.abs(out.cards[0].change-20)<0.00001);
  assert.equal(out.cards[1].change,null);
  assert.equal(out.cards[1].days,1);
  const scoped=await browseLive(DB,{product:'Series B',team:'LAL',player:'p',grade:'psa10',sort:'price',page:1},date,latest);
  assert.equal(scoped.count,1);
  assert.equal(scoped.cards[0].price,8000);
  const stale=await browseLive(DB,{grade:'raw',sort:'price',page:1},'2026-12-04',latest);
  assert.ok(stale.cards.every(c=>c.price===null && c.change===null));
  assert.equal(cutoff('2028-02-29'),'2025-02-28');
});
test('a mismatched feed count leaves no published date or partial quotes',async t=>{
  const DB=createDb();
  t.mock.method(globalThis,'fetch',async()=>Response.json({
    date,currency:'USD',complete:true,cardCount:2,cards:[card('a','Series A','LAL',1000)]
  }));
  await assert.rejects(ingest({DB,SCP_FEED_URL:'https://feed.example/cards'},date),/count did not match/);
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM snapshots').bind().first()).n,0);
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM quotes').bind().first()).n,0);
});
