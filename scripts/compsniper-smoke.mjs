import {searchSold} from './compsniper-api.mjs';

try{
  const {summary}=await searchSold('nintendo switch oled',{filters:{count:'30',relevance:'true'}});
  console.log(JSON.stringify({keyword:'nintendo switch oled',median:summary?.median??null,
    currency:summary?.currency??null,sampleSize:summary?.count??0}));
}catch(error){
  console.error(error.message);
  process.exitCode=1;
}
