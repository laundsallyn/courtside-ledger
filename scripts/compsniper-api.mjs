import {setTimeout as wait} from 'node:timers/promises';

const endpoint='https://api.compsniper.com/v1/scrape';
function serverDelay(value){
  if(value==null||value==='')return null;
  const seconds=Number(value);
  if(Number.isFinite(seconds))return Math.max(0,seconds*1000);
  const parsed=Date.parse(value);
  return Number.isFinite(parsed)?Math.max(0,parsed-Date.now()):null;
}
export async function searchSold(keyword,{key=process.env.COMPSNIPER_API_KEY,filters={},read=fetch,sleep=wait}={}){
  if(!key?.trim())throw new Error('Set COMPSNIPER_API_KEY to query CompSniper');
  const url=new URL(endpoint);
  url.search=new URLSearchParams({...filters,keyword,ebaySite:'ebay.com',sold:'true'}).toString();
  for(let attempt=0;attempt<4;attempt++){
    let response;
    try{
      response=await read(url,{headers:{Authorization:'Bearer '+key.trim(),Accept:'application/json'},
        redirect:'error',signal:AbortSignal.timeout(75000)});
    }catch{
      if(attempt===3)throw new Error('Could not reach CompSniper after four attempts');
      await sleep(1000*2**attempt);
      continue;
    }
    const payload=await response.json().catch(()=>null);
    if(response.ok){
      if(!Array.isArray(payload?.items))throw new Error('CompSniper response contains no listings array');
      return payload;
    }
    const code=payload?.code;
    if(code==='quota_exceeded')throw new Error('CompSniper monthly request quota exhausted');
    const retryable=(response.status===429||[500,502,503,504].includes(response.status));
    if(!retryable||attempt===3)throw new Error('CompSniper returned HTTP '+response.status);
    const delay=serverDelay(response.headers.get('Retry-After'))??serverDelay(payload?.retry_after)??1000*2**attempt;
    if(delay>90000)throw new Error('CompSniper requested a retry delay longer than this collection can wait');
    await sleep(delay+Math.floor(Math.random()*350));
  }
}
