const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const state = {mode:'product',view:'grid',product:'',team:'',player:'',grade:'raw',sort:'featured',q:'',page:1};
const results = $('#results');
const dialog = $('#dialog');
let current;
let listingCall;
let detailCall;
const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const countFmt = new Intl.NumberFormat('zh-CN');
const money = value => value==null ? '—' : currency.format(value/100);
const safe = value => String(value ?? '').replace(/[&<>"']/g,letter=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[letter]);
const icons = {
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  team:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="9" cy="7" r="4"/>',
  card:'<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 7h6M9 17h3m-3-3 2-3 2 2 2-1"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  reset:'<path d="M3 12a9 9 0 1 1 2.8 6.5M3 5v7h7"/>',
  grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
};
for(const node of all('[data-icon]')) node.innerHTML='<svg aria-hidden="true" class="icon" viewBox="0 0 24 24">'+icons[node.dataset.icon]+'</svg>';
const picture = (card,klass='') => card.image
  ? '<img class="'+klass+'" src="'+safe(card.image)+'" alt="'+safe(card.name+' #'+card.number)+'" loading="lazy" decoding="async">'
  : '<span class="no-image '+klass+'" aria-label="暂无卡图">暂无卡图</span>';
function replaceBrokenImage(event){
  const element=event.target;
  if (element.tagName!=='IMG' || element.classList.contains('hero-card')) return;
  const replacement=document.createElement('span');
  replacement.className='no-image '+element.className;
  replacement.textContent='暂无卡图';
  element.replaceWith(replacement);
}
document.addEventListener('error',replaceBrokenImage,true);
const moveClass=value=>value>0?'up':value<0?'down':'';
const movement=value=>'<span class="movement '+moveClass(value)+'" aria-label="日涨跌幅 '+(value==null?'暂无':value.toFixed(2)+'%')+'">'+
  (value==null?'—':(value>0?'+':'')+value.toFixed(2)+'%')+'</span>';
function graph(prices,big=false,value=null){
  const actual=prices.filter(n=>n!=null);
  if (actual.length<2) return '';
  const min=Math.min(...actual), max=Math.max(...actual);
  const width=big?360:64,height=big?130:20,margin=big?13:2;
  let penUp=true;
  const path=prices.map((n,i)=>{
    if(n==null){penUp=true;return '';}
    const x=margin+i*(width-margin*2)/(prices.length-1);
    const y=max===min?height/2:height-margin-(n-min)*(height-margin*2)/(max-min);
    const point=(penUp?'M':'L')+x.toFixed(2)+' '+y.toFixed(2);
    penUp=false;
    return point;
  }).join(' ');
  const grid=big?[.23,.5,.77].map(position=>'<path d="M12 '+height*position+' H348" stroke="#d9e6d9"/>').join(''):'';
  return '<svg class="'+(big?'history-chart':'spark '+moveClass(value))+'" viewBox="0 0 '+width+' '+height+'" aria-hidden="true">'+grid+
    '<path d="'+path+'" fill="none" stroke="'+(big?'#387554':'currentColor')+'" stroke-width="'+(big?2.5:1.6)+'" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
const button = (card,contents,cls='text-button') => '<button type="button" class="'+cls+'" data-card="'+safe(card.id)+'">'+contents+'</button>';
const teamLine = c => safe(c.teamName+' · '+c.team+(c.playerZh?' · '+c.playerZh:''));
const context = c => safe(c.product+' · #'+c.number);
const itemTitle = c => safe(c.name+(c.parallel && c.parallel!=='Base' && !c.name.includes(c.parallel) ? ' · '+c.parallel : ''));
const saleNote = c => c.tracked===false?'试点暂未追踪':c.count>0?'7 日 '+countFmt.format(c.count)+' 笔成交': '近 7 日暂无匹配成交';
const dataName = source=>source==='compsniper'?'CompSniper · eBay US':'SportsCardsPro';
function cardTile(c) {
  return '<article class="tile">'+button(c,(c.rookie?'<span class="tag">新秀卡</span>':'')+picture(c),'art-button')+
    '<div class="tile-body"><span class="card-context">'+context(c)+'</span><h3>'+button(c,itemTitle(c))+'</h3>'+
    '<span class="card-team">'+teamLine(c)+'</span>'+
    '<div class="quote"><div><span>'+(Object.hasOwn(c,'tracked')?'当日成交均价':'当日价格')+'</span><strong>'+money(c.price)+'</strong></div><div><span>7 日均价</span><strong>'+money(c.avg)+'</strong></div></div>'+
    (Object.hasOwn(c,'tracked')?'<span class="card-team">'+saleNote(c)+'</span>':'')+
    '<div class="tile-end"><span title="较前一日涨跌幅">'+movement(c.change)+'</span>'+graph(c.trend||[],false,c.change)+'</div></div></article>';
}
function table(items) {
  const sales=Object.hasOwn(items[0],'tracked');
  return '<table><thead><tr><th scope="col">卡牌</th><th scope="col">球队</th><th scope="col">'+(sales?'当日成交均价':'当日价格')+'</th><th scope="col">7 日均价</th><th scope="col">日涨跌幅</th></tr></thead><tbody>'+
    items.map(c=>'<tr><td><div class="table-card">'+picture(c,'thumb')+'<div>'+button(c,itemTitle(c))+'<span class="card-context">'+context(c)+'</span></div></div></td><td>'+teamLine(c)+'</td>'+
    '<td class="num">'+money(c.price)+'</td><td class="num">'+money(c.avg)+(sales?'<span class="card-team">'+saleNote(c)+'</span>':'')+'</td><td>'+movement(c.change)+'</td></tr>').join('')+'</tbody></table>';
}
function showResults(data){
  results.classList.toggle('table',state.view==='table'&&data.cards.length>0);
  results.innerHTML=data.cards.length===0
    ? '<div class="empty"><strong>没有符合条件的卡牌</strong>试试清空筛选，或搜索其他球员和卡号。</div>'
    : state.view==='table'?table(data.cards):data.cards.map(cardTile).join('');
  $('#result-count').textContent=countFmt.format(data.count)+' 张卡牌';
  const status=$('#status');
  status.classList.toggle('preview',data.mode==='demo');
  const statusLabel=data.mode==='demo'
    ? (data.sourceConfigured?'等待首份快照':'示例行情 · 等待接入')
    : (data.asOf===data.today ? '行情已更新 · '+data.asOf : '最近采集 · '+data.asOf);
  status.innerHTML='<i></i> '+safe(statusLabel);
  $('#result-mode').textContent=data.mode==='demo'?'演示报价':
    (data.asOf===data.today?dataName(data.source)+' · '+data.asOf:'最近快照 '+data.asOf+' · 今日待更新');
  $('#grade option[value="grade9"]').textContent=data.source==='compsniper'?'PSA 9':'Grade 9';
  $('#result-mode').classList.toggle('live',data.mode==='live'&&data.asOf===data.today);
  $('#set-count').textContent=countFmt.format(data.summary.products);
  $('#team-count').textContent=countFmt.format(data.summary.teams);
  $('#card-count').textContent=countFmt.format(data.summary.cards);
  const total=Math.max(1,Math.ceil(data.count/data.pageSize));
  $('#pagination').hidden=total<2;
  $('#previous').disabled=data.page<=1;
  $('#next').disabled=data.page>=total;
  $('#page-label').textContent=data.page+' / '+total;
}
function selectOptions(name,items,label){
  const select=$('#'+name);
  select.replaceChildren(new Option(label,''),...items.map(([value,text])=>new Option(name==='team'?text+' · '+value:text,value)));
  if (state[name] && !items.some(item=>item[0]===state[name])) state[name]='';
  select.value=state[name];
}
async function refresh(){
  listingCall?.abort();
  const request=new AbortController();
  listingCall=request;
  results.setAttribute('aria-busy','true');
  const params=new URLSearchParams();
  for (const name of ['product','team','player','grade','sort','q','page']) if(state[name]) params.set(name,state[name]);
  try{
    const res=await fetch('/api/cards?'+params,{signal:request.signal});
    if(!res.ok) throw new Error('Price list request failed');
    const data=await res.json();
    if (request.signal.aborted) return;
    current=data;
    selectOptions('product',data.facets.products,'全部系列');
    selectOptions('team',data.facets.teams,'全部球队');
    selectOptions('player',data.facets.players,'全部球员');
    showResults(data);
  }catch(error){
    if(request.signal.aborted)return;
    current=null;
    results.classList.remove('table');
    results.innerHTML='<div class="empty"><strong>行情暂时无法读取</strong><button class="text-button" data-retry="true" type="button">重新加载</button></div>';
    $('#result-count').textContent='加载失败';
  }finally{
    if(!request.signal.aborted) results.setAttribute('aria-busy','false');
  }
}
function changeFilter(key,value){
  const clearByField={product:['team','player'],team:['player'],player:[],grade:[],sort:[],q:[]};
  state[key]=value;
  for (const name of clearByField[key]) {
    state[name]='';
    $('#'+name).value='';
  }
  state.page=1;
  refresh();
}
for (const key of ['product','team','player','grade','sort']) $('#'+key).addEventListener('change',event=>changeFilter(key,event.target.value));
let searchTimer;
$('#search').addEventListener('input',event=>{
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>changeFilter('q',event.target.value.trim()),200);
});
$('#search-form').addEventListener('submit',event=>{
  event.preventDefault();
  clearTimeout(searchTimer);
  changeFilter('q',$('#search').value.trim());
});
for (const node of all('[data-mode]')) node.addEventListener('click',()=>{
  if (state.mode===node.dataset.mode) return;
  state.mode=node.dataset.mode;
  state.product='';
  $('#product').value='';
  $('#product-field').hidden=state.mode==='team';
  for (const option of all('[data-mode]')) option.setAttribute('aria-pressed',String(option===node));
  state.page=1;
  refresh();
});
for (const node of all('[data-view]')) node.addEventListener('click',()=>{
  state.view=node.dataset.view;
  for (const option of all('[data-view]')) option.setAttribute('aria-pressed',String(option===node));
  if(current) showResults(current);
});
$('#reset').addEventListener('click',()=>{
  clearTimeout(searchTimer);
  Object.assign(state,{product:'',team:'',player:'',grade:'raw',sort:'featured',q:'',page:1});
  for(const key of ['product','team','player','grade','sort']) $('#'+key).value=state[key];
  $('#search').value='';
  refresh();
});
for (const [id,delta] of [['previous',-1],['next',1]]) $('#'+id).addEventListener('click',()=>{
  state.page+=delta;
  refresh();
  $('#market').scrollIntoView({block:'start'});
});
function showDialog(html){
  $('#dialog-content').innerHTML=html;
  if(!dialog.open)dialog.showModal();
}
$('#about').addEventListener('click',()=>showDialog(
  '<div class="dialog-heading"><span class="eyebrow">DATA &amp; METHODOLOGY</span><h2 id="dialog-title">数据来源与计算口径</h2></div>'+
  '<div class="dialog-copy"><p>产品范围按实际发行日期滚动三年，以卡面或 Topps 官方清单标注的球队归类。</p>'+
  (current?.source==='compsniper'
    ?'<p>试点目录使用 CompSniper 的 eBay 美国站成交。按卡号、版本和裸卡／PSA 9／PSA 10 分组。按 eBay 返回的成交日计算当日与 7 日成交均价，运费另计。Best Offer 仅纳入已知的实付价。日涨跌幅比较相邻自然日的成交均价，缺任一天显示「—」。</p>'
    :'<p>价格以美元展示，可切换裸卡、Grade 9 或 PSA 10。当日价格为当天的 SportsCardsPro 估值快照。7 日均价按含今天在内的 7 个自然日计算，仅使用已采集的价格。日涨跌幅是当日价格相对前一日价格的变化，缺任一天价格时显示「—」。</p>')+
  '<p>采集目标为新加坡时间每天 10:00。'+(current?.mode==='live'?'最近成功快照日期为 '+safe(current.asOf)+'。':'当前示例目录仅收录部分卡牌，演示报价为模拟数据。')+'</p>'+
  (current?.source==='compsniper'
    ?'<p><a href="https://compsniper.com/methodology" target="_blank" rel="noopener noreferrer">CompSniper 数据说明</a></p>'
    :'<p><a href="https://www.sportscardspro.com/api-documentation" target="_blank" rel="noopener noreferrer">SportsCardsPro 数据文档</a></p>')+'</div>'));
const gradeLabel={raw:'裸卡 · Ungraded',grade9:'Grade 9',psa10:'PSA 10'};
async function openCard(id){
  detailCall?.abort();
  const call=new AbortController();
  detailCall=call;
  const grade=state.grade;
  showDialog('<div class="dialog-heading"><h2 id="dialog-title">正在读取卡牌</h2></div>');
  try {
    const res=await fetch('/api/cards/'+encodeURIComponent(id)+'?grade='+grade,{signal:call.signal});
    if(!res.ok)throw new Error('Detail request failed');
    const data=await res.json();
    if(call.signal.aborted)return;
    const {card:c,history:source,mode}=data;
    const sales=data.source==='compsniper';
    const now=current.today;
    const daily=new Map(source.map(item=>[item.day,item.price]));
    const history=Array.from({length:8},(_,i)=>{
      const day=new Date(Date.parse(now+'T12:00:00Z')-(7-i)*86400000).toISOString().slice(0,10);
      return {day,price:daily.get(day)??null};
    });
    showDialog('<div class="dialog-heading"><span class="eyebrow">'+safe(c.product+' · #'+c.number)+'</span><h2 id="dialog-title">'+itemTitle(c)+'</h2></div>'+
      '<div class="detail-layout">'+picture(c,'detail-image')+'<div><span class="card-team">'+teamLine(c)+'</span><p class="detail-note">'+safe(sales&&grade==='grade9'?'PSA 9':gradeLabel[grade])+
      (mode==='demo'?' · 模拟报价':' · '+dataName(data.source))+'</p><div class="detail-prices"><div><span>'+(sales?'当日成交均价':'当日价格')+'</span><strong>'+money(c.price)+'</strong></div>'+
      '<div><span>7 日均价</span><strong>'+money(c.avg)+'</strong></div><div><span>日涨跌幅</span>'+movement(c.change)+'</div></div>'+
      '<a class="source" target="_blank" rel="noopener noreferrer" href="'+safe(c.sourceUrl)+'">'+(sales?'在 eBay 查看相关成交':'查看 SportsCardsPro 原卡')+'</a></div></div>'+
      graph(history.map(i=>i.price),true)+
      '<div class="history-days" aria-label="每日价格历史">'+history.map(i=>'<div>'+i.day.slice(5)+'<strong>'+money(i.price)+'</strong></div>').join('')+'</div>'+
      '<p class="detail-note">'+(sales?saleNote(c)+(c.lastSaleDay?' · 样本最近成交 '+safe(c.lastSaleDay):'')+
        (c.sampleLimited?' · 来源还有更多结果':''):'最近 7 个自然日已有 '+c.days+' 天价格。报价单位为 USD。')+'</p>');
  }catch(error){
    if(!call.signal.aborted)showDialog('<div class="dialog-heading"><h2 id="dialog-title">暂时无法读取卡牌</h2></div><p>可以关闭窗口后重试。</p>');
  }
}
dialog.addEventListener('close',()=>detailCall?.abort());
results.addEventListener('click',event=>{
  const card=event.target.closest('[data-card]');
  if(card)openCard(card.dataset.card);
  if(event.target.closest('[data-retry]'))refresh();
});
refresh();
