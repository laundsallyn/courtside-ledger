import assets from './assets.js';
import {demoCards, teams} from './demo.mjs';

const timeZone = 'Asia/Singapore';
const days = new Intl.DateTimeFormat('en-CA', {timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const today = () => days.format(new Date());
const pageSize = 16;
const grades = new Set(['raw','grade9','psa10']);
const columns = 'c.id,c.product_id AS productId,c.product,c.release_date AS releaseDate,c.team,c.team_name AS teamName,c.player_id AS playerId,c.player,c.player_zh AS playerZh,c.name,c.number,c.parallel,c.rookie,c.image,c.source_url AS sourceUrl';
const orderBy = {
  featured:'releaseDate DESC, player COLLATE NOCASE, id', price:'price DESC NULLS LAST, id',
  avg:'avg DESC NULLS LAST, id', change:'change DESC NULLS LAST, id', new:'releaseDate DESC, id',
  name:'player COLLATE NOCASE, id'
};
const commonHeaders = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src https: data: 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"
};
const json = (data,status=200) => Response.json(data,{status,headers:{...commonHeaders,'Cache-Control':'private, no-store'}});
const rows = async (db,sql,parameters=[]) => (await db.prepare(sql).bind(...parameters).all()).results;
const dayAdd = (date,delta) => new Date(Date.parse(date+'T12:00:00Z') + delta*86400000).toISOString().slice(0,10);
const cutoff = date => {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year-3,month,0)).getUTCDate();
  return new Date(Date.UTC(year-3,month-1,Math.min(day,last))).toISOString().slice(0,10);
};
const validDate = date => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && dayAdd(date,0)===date;
const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');

function demoQuote(card, grade, date) {
  const base = Math.round(card.price * ({raw:1, grade9:1.68, psa10:4.82})[grade]);
  const points = [0.88,0.925,0.915,0.979,0.945,0.99,1/(1+card.trend/100),1];
  return points.map((factor,index) => ({
    day:dayAdd(date,index-7),
    price:Math.round(base * (factor + (index < 6 ? (card.rank % 4 - 2) * (index % 2 ? .017 : -.020) : 0)))
  }));
}
function stats(history,date) {
  const byDay = new Map(history.map(item=>[item.day,item.price]));
  const price = byDay.get(date) ?? null;
  const prev = byDay.get(dayAdd(date,-1));
  const window = history.filter(item=>item.day >= dayAdd(date,-6) && item.day <= date && item.price!==null);
  return {
    price, avg:window.length ? window.reduce((sum,item)=>sum+item.price,0)/window.length : null,
    days:window.length, change:price !== null && prev > 0 ? (price/prev-1)*100 : null
  };
}
function facets(cards,options) {
  const inProduct = cards.filter(c=>!options.product || c.productId===options.product);
  const inTeam = inProduct.filter(c=>!options.team || c.team===options.team);
  const pairs = (items,key,label) => Array.from(new Map(items.map(c=>[c[key],c[label]]))).sort((a,b)=>a[1].localeCompare(b[1]));
  return {
    products:pairs(cards,'productId','product'), teams:pairs(inProduct,'team','teamName'),
    players:Array.from(new Map(inTeam.map(c=>[c.playerId,c.player+(c.playerZh ? ' · '+c.playerZh : '')]))).sort((a,b)=>a[1].localeCompare(b[1]))
  };
}
function browseDemo(options,date) {
  const found = demoCards.filter(card=>
    (!options.product || options.product===card.productId) &&
    (!options.team || options.team===card.team) &&
    (!options.player || options.player===card.playerId) &&
    (!options.q || normalize([card.name,card.playerZh,card.product,card.team,card.teamName,'#'+card.number].join(' ')).includes(normalize(options.q)))
  ).map(card=>{
    const history = demoQuote(card,options.grade,date);
    return {...card,...stats(history,date),trend:history.slice(1).map(item=>item.price)};
  });
  const {sort, page} = options;
  if (['price','avg','change'].includes(sort)) found.sort((a,b)=>(b[sort] ?? -Infinity)-(a[sort] ?? -Infinity));
  if (sort==='new') found.sort((a,b)=>b.releaseDate.localeCompare(a.releaseDate));
  if (sort==='name') found.sort((a,b)=>a.player.localeCompare(b.player));
  return {
    mode:'demo', asOf:null, count:found.length, page, pageSize,
    summary:{products:new Set(demoCards.map(c=>c.productId)).size,teams:new Set(demoCards.map(c=>c.team)).size,cards:demoCards.length},
    facets:facets(demoCards,options), cards:found.slice((page-1)*pageSize,page*pageSize)
  };
}
async function browseLive(db,options,date,latest) {
  const base = " FROM cards c JOIN quotes latest ON latest.card_id=c.id AND latest.run_id=? WHERE c.release_date BETWEEN ? AND ?";
  const scope = [latest.run_id,cutoff(date),date];
  const selectProduct = options.product ? ' AND c.product_id=?' : '';
  const selectTeam = options.team ? ' AND c.team=?' : '';
  const productScope = options.product ? [...scope,options.product] : scope;
  const teamScope = options.team ? [...productScope,options.team] : productScope;
  const selectPlayer = options.player ? ' AND c.player_id=?' : '';
  const playerScope = options.player ? [...teamScope,options.player] : teamScope;
  const search = (options.q ?? '').toLowerCase().replace(/[\\%_]/g,'\\$&');
  const searchSql = search ? " AND LOWER(c.name||' '||c.player_zh||' '||c.product||' '||c.team||' '||c.team_name||' #'||c.number) LIKE ? ESCAPE '\\'" : '';
  const queryScope = search ? [...playerScope,'%'+search+'%'] : playerScope;
  const where = base+selectProduct+selectTeam+selectPlayer+searchSql;
  const {grade,page,sort} = options;
  const filtered = 'SELECT '+columns+where;
  const statement = `
    WITH filtered AS (${filtered}), prices AS (
      SELECT f.id, MAX(CASE WHEN s.day=? THEN q.${grade} END) AS price,
        MAX(CASE WHEN s.day=? THEN q.${grade} END) AS prev,
        AVG(CASE WHEN s.day>=? THEN q.${grade} END) AS avg,
        COUNT(CASE WHEN s.day>=? THEN q.${grade} END) AS days
      FROM filtered f LEFT JOIN quotes q ON q.card_id=f.id AND q.run_id IN (SELECT run_id FROM snapshots WHERE day BETWEEN ? AND ?)
      LEFT JOIN snapshots s ON s.run_id=q.run_id GROUP BY f.id
    )
    SELECT f.*, p.price, p.avg, p.days,
      CASE WHEN p.prev>0 AND p.price IS NOT NULL THEN (1.0*p.price/p.prev-1)*100 END AS change
    FROM filtered f JOIN prices p ON p.id=f.id
    ORDER BY ${orderBy[sort]} LIMIT ? OFFSET ?
  `;
  const [summary,products,teamOptions,players,count,result] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS cards, COUNT(DISTINCT product_id) AS products, COUNT(DISTINCT team) AS teams'+base).bind(...scope).first(),
    rows(db,'SELECT DISTINCT c.product_id AS id,c.product AS label'+base+' ORDER BY label DESC',scope),
    rows(db,'SELECT DISTINCT c.team AS id,c.team_name AS label'+base+selectProduct+' ORDER BY id',productScope),
    rows(db,"SELECT DISTINCT c.player_id AS id, c.player || CASE WHEN c.player_zh='' THEN '' ELSE ' · '||c.player_zh END AS label"+base+selectProduct+selectTeam+' ORDER BY label',teamScope),
    db.prepare('SELECT COUNT(*) AS n'+where).bind(...queryScope).first(),
    rows(db,statement,[...queryScope,date,dayAdd(date,-1),dayAdd(date,-6),dayAdd(date,-6),dayAdd(date,-7),date,pageSize,(page-1)*pageSize])
  ]);
  const pair = options => options.map(item=>[item.id,item.label]);
  return {mode:'live',asOf:latest.day,count:count.n,page,pageSize,summary,
    facets:{products:pair(products),teams:pair(teamOptions),players:pair(players)},cards:result};
}
function optionsFor(url) {
  const q = url.searchParams;
  const sort = q.get('sort');
  return {
    product:q.get('product')?.slice(0,100), team:q.get('team')?.slice(0,10), player:q.get('player')?.slice(0,100),
    q:q.get('q')?.trim().slice(0,100), sort:Object.hasOwn(orderBy,sort) ? sort : 'featured',
    grade:grades.has(q.get('grade')) ? q.get('grade') : 'raw',
    page:Math.max(1,Math.min(100000,Number.parseInt(q.get('page'),10)||1))
  };
}
const latestSnapshot = (db,date) => db?.prepare('SELECT * FROM snapshots WHERE day<=? ORDER BY day DESC LIMIT 1').bind(date).first();
async function detail(db,id,grade,date,latest) {
  if (!latest) {
    const card=demoCards.find(item=>item.id===id);
    if (!card) return json({error:'未找到卡牌'},404);
    const history=demoQuote(card,grade,date);
    return json({card:{...card,...stats(history,date)},history,mode:'demo'});
  }
  const card=await db.prepare('SELECT '+columns+' FROM cards c JOIN quotes q ON q.card_id=c.id AND q.run_id=? WHERE c.id=? AND c.release_date BETWEEN ? AND ?')
    .bind(latest.run_id,id,cutoff(date),date).first();
  if (!card) return json({error:'未找到卡牌'},404);
  const history=await rows(db,'SELECT s.day,q.'+grade+' AS price FROM quotes q JOIN snapshots s ON s.run_id=q.run_id WHERE q.card_id=? AND s.day BETWEEN ? AND ? ORDER BY s.day',
    [id,dayAdd(date,-7),date]);
  return json({card:{...card,...stats(history,date)},history,mode:'live'});
}

function sourceUrl(raw, origin) {
  try {
    const url = new URL(raw,origin);
    if (url.protocol==='https:' && !url.username && !url.password) return url;
  } catch {}
  throw new Error('Feed URL must use HTTPS');
}
function cardRow(row, date) {
  const required=['id','productId','product','releaseDate','playerId','player','name','number','team','sourceUrl'];
  if (!row || required.some(key=>typeof row[key]!=='string' || !row[key].trim() || row[key].length>250)) throw new Error('Feed card metadata is incomplete');
  if (!validDate(row.releaseDate) || !/Topps/i.test(row.product) || !teams[row.team]) throw new Error('Feed card scope is invalid');
  const link=sourceUrl(row.sourceUrl);
  if (!['sportscardspro.com','www.sportscardspro.com'].includes(link.hostname) || !link.pathname.startsWith('/game/basketball-cards-')) throw new Error('Card source is invalid');
  if (row.releaseDate<cutoff(date) || row.releaseDate>date) return null;
  const price = key => {
    const value = row.prices?.[key];
    if (value==null) return null;
    if (!Number.isSafeInteger(value) || value<0) throw new Error('Prices must use nonnegative USD cents');
    return value;
  };
  const teamName=teams[row.team];
  return {...row,teamName,playerZh:String(row.playerZh || '').slice(0,120),parallel:String(row.parallel || '').slice(0,120),
    rookie:row.rookie===true ? 1:0,image:row.image ? sourceUrl(row.image).href : null, sourceUrl:link.href,
    raw:price('raw'),grade9:price('grade9'),psa10:price('psa10')};
}

async function saveCards(db,runId,items) {
  // Keep each bound JSON string below D1's 2 MB limit even with long UTF-8 card metadata.
  for (let i=0;i<items.length;i+=240) {
    const cards=items.slice(i,i+240);
    const data=JSON.stringify(cards.map(c=>[
      c.id,c.productId,c.product,c.releaseDate,c.team,c.teamName,c.playerId,c.player,c.playerZh,c.name,c.number,c.parallel,c.rookie,c.image,c.sourceUrl
    ]));
    const prices=JSON.stringify(cards.map(c=>[c.id,c.raw,c.grade9,c.psa10]));
    const metadata=Array.from({length:15},(_,i)=>"json_extract(value,'$["+i+"]')").join(',');
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO cards SELECT ${metadata} FROM json_each(?)`).bind(data),
      db.prepare(`INSERT INTO quotes SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]')
        FROM json_each(?)`).bind(runId,prices)
    ]);
  }
}
async function fetchFeed(url,token) {
  const response=await fetch(url,{headers:token ? {Authorization:'Bearer '+token,Accept:'application/json'}:{Accept:'application/json'},
    redirect:'error',signal:AbortSignal.timeout(25000)});
  if (!response.ok) throw new Error('Feed returned HTTP '+response.status);
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let bytes=0;
  let text='';
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    bytes+=value.byteLength;
    if (bytes > 4_000_000) {
      await reader.cancel();
      throw new Error('Feed part exceeds 4 MB; split it into smaller shards');
    }
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}

async function ingest(env,date) {
  if (!env.DB) return {ok:false, reason:'db_unavailable'};
  if (!env.SCP_FEED_URL) return {ok:false, reason:'feed_not_configured'};
  const db=env.DB;
  const existing=await db.prepare('SELECT * FROM snapshots WHERE day=?').bind(date).first();
  if (existing) return {ok:true,date,cards:existing.card_count,state:'already_current'};
  const endpoint=sourceUrl(env.SCP_FEED_URL);
  const manifest=await fetchFeed(endpoint,env.SCP_FEED_TOKEN);
  if (manifest.date!==date || manifest.currency!=='USD' || manifest.complete!==true ||
      !Number.isSafeInteger(manifest.cardCount) || manifest.cardCount<1) throw new Error('Feed must attest a complete same-day USD snapshot and card count');
  const parts=manifest.parts || [];
  if (!Array.isArray(parts) || parts.length>200 || (parts.length && Array.isArray(manifest.cards))) throw new Error('Invalid feed shard list');
  const runId=crypto.randomUUID();
  let count=0;
  let seen=0;
  try {
    async function savePart(cards) {
      if (!Array.isArray(cards) || cards.length<1) throw new Error('Feed part is empty');
      seen += cards.length;
      const clean=cards.map(row=>cardRow(row,date)).filter(Boolean);
      await saveCards(db,runId,clean);
      count+=clean.length;
    }
    if (!parts.length) await savePart(manifest.cards);
    for (const item of parts) {
      const part=sourceUrl(item,endpoint);
      if (part.origin!==endpoint.origin) throw new Error('Feed shards must share the feed origin');
      const value=await fetchFeed(part,env.SCP_FEED_TOKEN);
      if (value.date!==date) throw new Error('Feed shard date differs from manifest');
      await savePart(value.cards);
    }
    if (seen!==manifest.cardCount || !count) throw new Error('Feed count did not match the manifest or scope was empty');
    const commit=await db.prepare('INSERT OR IGNORE INTO snapshots(day,run_id,captured_at,card_count) VALUES (?,?,?,?)')
      .bind(date,runId,new Date().toISOString(),count).run();
    if (commit.meta.changes===0) {
      await db.prepare('DELETE FROM quotes WHERE run_id=?').bind(runId).run();
      const winner=await db.prepare('SELECT card_count FROM snapshots WHERE day=?').bind(date).first();
      return {ok:true,date,cards:winner.card_count,state:'already_current'};
    }
    return {ok:true,date,cards:count,state:'saved'};
  } catch (error) {
    await db.prepare('DELETE FROM quotes WHERE run_id=? AND NOT EXISTS (SELECT 1 FROM snapshots WHERE run_id=?)').bind(runId,runId).run();
    throw error;
  }
}
const toolList=[
  {name:'snapshot_status',description:'Check SportsCardsPro bulk feed configuration and last successful daily price snapshot.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'collect_daily_prices',description:'Collect an authorized complete SportsCardsPro snapshot for today in Singapore, or return its existing saved result.',inputSchema:{type:'object',properties:{},additionalProperties:false}}
];
async function mcp(request,env,date) {
  const call=await request.json();
  const send=result=>json({jsonrpc:'2.0',id:call.id??null,result});
  if (call.method==='server/discover') return send({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  if (call.method==='tools/list') return send({tools:toolList});
  if (call.method==='tools/call' && toolList.some(tool=>tool.name===call.params?.name)) {
    const collect=call.params.name==='collect_daily_prices';
    let data;
    try {
      const meta=await latestSnapshot(env.DB,date);
      data=collect ? await ingest(env,date) : {ok:true,storage:!!env.DB,sourceConfigured:!!env.SCP_FEED_URL,latest:meta?.day??null,cards:meta?.card_count??0};
    } catch (err) {
      console.warn('Daily feed request failed',err.name);
      data={ok:false,reason:'snapshot_failed'};
    }
    return send({isError:!data.ok,content:[{type:'text',text:JSON.stringify(data)}]});
  }
  return json({jsonrpc:'2.0',id:call.id??null,error:{code:-32601,message:'Method not found'}});
}
const fileTypes={'/':'text/html; charset=utf-8','/styles.css':'text/css; charset=utf-8','/app.js':'text/javascript; charset=utf-8'};
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (request.method==='GET' && Object.hasOwn(fileTypes,url.pathname)) {
      return new Response(assets[url.pathname==='/'?'index.html':url.pathname.slice(1)],
        {headers:{...commonHeaders,'Content-Type':fileTypes[url.pathname],'Cache-Control':'private, no-cache'}});
    }
    const date=today();
    try {
      if (url.pathname==='/mcp' && request.method==='POST') return await mcp(request,env,date);
      if (request.method!=='GET') return json({error:'Method not allowed'},405);
      if (url.pathname==='/api/cards' || url.pathname.startsWith('/api/cards/')) {
        const latest=await latestSnapshot(env.DB,date);
        const options=optionsFor(url);
        if (url.pathname!=='/api/cards') return await detail(env.DB,decodeURIComponent(url.pathname.slice(11)),options.grade,date,latest);
        const data=latest ? await browseLive(env.DB,options,date,latest) : browseDemo(options,date);
        return json({...data,today:date,sourceConfigured:!!env.SCP_FEED_URL});
      }
      return json({error:'页面不存在'},404);
    } catch (err) {
      console.warn('Site request failed:',err.message);
      return json({error:'暂时无法读取行情'},503);
    }
  }
};
export {browseDemo,browseLive,cardRow,cutoff,ingest,stats};
