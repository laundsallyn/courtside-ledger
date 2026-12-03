export const timeZone = 'Asia/Singapore';
const dayFormat = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
export const today = (date = new Date()) => dayFormat.format(date);
export const dayAdd = (date,delta) => new Date(Date.parse(date+'T12:00:00Z')+delta*86400000).toISOString().slice(0,10);
export const gradeKeys = ['raw','grade9','psa10'];
export const gradeIndex = grade => Math.max(0,gradeKeys.indexOf(grade));
export const validDate = date => typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && dayAdd(date,0)===date;
export function cutoff(date) {
  const [year,month,day]=date.split('-').map(Number);
  const last=new Date(Date.UTC(year-3,month,0)).getUTCDate();
  return new Date(Date.UTC(year-3,month-1,Math.min(day,last))).toISOString().slice(0,10);
}
export function stats(history,date) {
  const byDay=new Map(history.map(item=>[item.day,item.price]));
  const price=byDay.get(date)??null;
  const previous=byDay.get(dayAdd(date,-1));
  const window=history.filter(item=>item.day>=dayAdd(date,-6) && item.day<=date && item.price!==null);
  return {
    price, avg:window.length ? window.reduce((sum,item)=>sum+item.price,0)/window.length : null,
    days:window.length, change:price!==null && previous>0 ? (price/previous-1)*100 : null
  };
}
