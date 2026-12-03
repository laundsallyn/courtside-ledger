import {cardRow,sourceUrl} from '../lib/feed-card.mjs';
import {gradeKeys,validDate} from '../lib/prices.mjs';

const csvFields=['loose-price','graded-price','manual-only-price'];
function csvRecords(text) {
  const records=[];
  let record=[];
  let value='';
  let quoted=false;
  let afterQuote=false;
  const pushValue=()=>{record.push(value);value='';afterQuote=false;};
  const pushRecord=()=>{
    pushValue();
    if (record.some(column=>column!=='')) records.push(record);
    record=[];
  };
  for(let i=text.charCodeAt(0)===0xfeff?1:0;i<text.length;i++){
    const char=text[i];
    if(quoted){
      if(char==='"' && text[i+1]==='"'){value+='"';i++;}
      else if(char==='"'){quoted=false;afterQuote=true;}
      else value+=char;
    }else if(char===',')pushValue();
    else if(char==='\n'||char==='\r'){
      pushRecord();
      if(char==='\r'&&text[i+1]==='\n')i++;
    }else if(char==='"'&&!afterQuote&&!value)quoted=true;
    else if(afterQuote||char==='"')throw new Error('Invalid quoting in SportsCardsPro CSV');
    else value+=char;
  }
  if(quoted)throw new Error('Unclosed quote in SportsCardsPro CSV');
  if(record.length||value||afterQuote)pushRecord();
  return records;
}
function cents(raw) {
  const value=raw?.trim();
  if(!value||value==='-')return null;
  const match=/^\$?(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(value);
  if(!match)throw new Error('SportsCardsPro CSV contains a malformed USD amount');
  const price=Number(match[1].replaceAll(',',''))*100+Number((match[2]||'').padEnd(2,'0'));
  if(!Number.isSafeInteger(price))throw new Error('SportsCardsPro CSV contains an amount outside the supported range');
  return price;
}
function csvPrices(text) {
  const [header,...records]=csvRecords(text);
  const names=header?.map(value=>value.trim().toLowerCase())||[];
  const idColumn=names.indexOf('id');
  const priceColumns=csvFields.map(field=>names.indexOf(field));
  if(idColumn<0||priceColumns.some(idx=>idx<0))throw new Error('SportsCardsPro CSV is missing required price columns');
  return records.map(record=>{
    const id=record[idColumn]?.trim();
    if(!id||record.length!==names.length)throw new Error('SportsCardsPro CSV contains a malformed card row');
    return [id,Object.fromEntries(gradeKeys.map((grade,i)=>[grade,cents(record[priceColumns[i]] )]))];
  });
}
async function request(url,headers,representation,read) {
  let response;
  try{
    response=await read(url,{headers,redirect:'error',signal:AbortSignal.timeout(45000)});
  }catch{
    throw new Error('The authorized feed could not be reached');
  }
  if(!response.ok)throw new Error('The authorized feed returned HTTP '+response.status);
  try{
    return representation==='csv' ? await response.text() : await response.json();
  }catch{
    throw new Error('Could not read the authorized feed as '+representation);
  }
}
export async function collectFeed({url,token,date,read=fetch}){
  if(!validDate(date))throw new Error('Invalid collection date');
  const endpoint=sourceUrl(url);
  const readPart=(path,representation='json')=>{
    const target=sourceUrl(path,endpoint);
    if(target.origin!==endpoint.origin)throw new Error('Feed parts must share the configured HTTPS origin');
    const headers={Accept:representation==='csv'?'text/csv':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    return request(target,headers,representation,read);
  };
  const manifest=await readPart(endpoint.href);
  if(manifest?.date!==date||manifest.currency!=='USD'||manifest.complete!==true||
    !Number.isSafeInteger(manifest.cardCount)||manifest.cardCount<1){
    throw new Error('A complete SportsCardsPro snapshot with today’s Singapore date and USD currency was not available');
  }
  const formats=[Array.isArray(manifest.cards),Array.isArray(manifest.parts),typeof manifest.csv==='string'].filter(Boolean);
  if(formats.length!==1)throw new Error('Feed manifest must contain exactly one of cards, parts, or csv');
  const seen=new Set();
  const cards=[];
  const mediaCounts={missingImages:0,noPrices:0};
  function addRows(items){
    if(!Array.isArray(items)||!items.length)throw new Error('Feed part contains no cards');
    for(const input of items){
      if(seen.has(input?.id))throw new Error('Feed contains duplicate SportsCardsPro card IDs');
      seen.add(input?.id);
      const row=cardRow(input,date);
      if(!row)continue;
      const {id,productId,product,releaseDate,playerId,player,playerZh,name,number,team,teamName,parallel,rookie,image,sourceUrl,raw,grade9,psa10}=row;
      const prices=[raw,grade9,psa10];
      if(!image)mediaCounts.missingImages++;
      if(prices.every(value=>value===null))mediaCounts.noPrices++;
      cards.push({id,productId,product,releaseDate,playerId,player,playerZh,name,number,team,teamName,parallel,rookie,image,sourceUrl,prices});
    }
  }
  if(manifest.cards){
    addRows(manifest.cards);
  }else if(manifest.parts){
    if(!manifest.parts.length||manifest.parts.length>250)throw new Error('Feed manifest has an invalid number of parts');
    for(const path of manifest.parts){
      const part=await readPart(path);
      if(part?.date!==date)throw new Error('Feed part date does not match its manifest');
      addRows(part.cards);
    }
  }else{
    const catalog=await readPart(manifest.catalog);
    if(catalog?.date!==date||!Array.isArray(catalog.cards))throw new Error('Card catalog is missing or does not match the snapshot date');
    const byId=new Map();
    for(const row of catalog.cards){
      if(typeof row?.id!=='string'||byId.has(row.id))throw new Error('Card catalog contains a missing or duplicate ID');
      byId.set(row.id,row);
    }
    const csv=csvPrices(await readPart(manifest.csv,'csv'));
    if(csv.length!==byId.size)throw new Error('The CSV and Topps metadata catalog have different coverage');
    addRows(csv.map(([id,prices])=>{
      if(!byId.has(id))throw new Error('SportsCardsPro price CSV has a card without Topps metadata');
      return {...byId.get(id),prices};
    }));
  }
  if(seen.size!==manifest.cardCount||!cards.length||cards.length===mediaCounts.noPrices){
    throw new Error('SportsCardsPro snapshot is incomplete or has no usable quotes in scope');
  }
  return {cards,mediaCounts};
}
