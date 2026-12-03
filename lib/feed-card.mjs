import {cutoff,validDate} from './prices.mjs';
import {teams} from './demo.mjs';

export function sourceUrl(raw, origin) {
  try {
    if (typeof raw!=='string' || !raw.trim()) throw new Error();
    const url = new URL(raw,origin);
    if (url.protocol==='https:' && !url.username && !url.password) return url;
  } catch {}
  throw new Error('Feed URL must use HTTPS');
}

export function cardRow(row, date) {
  const required=['id','productId','product','releaseDate','playerId','player','name','number','team','sourceUrl'];
  if (!row || required.some(key=>typeof row[key]!=='string' || !row[key].trim() || row[key].length>250)) throw new Error('Feed card metadata is incomplete');
  if (!validDate(row.releaseDate) || !/\bTopps\b/i.test(row.product) || !Object.hasOwn(teams,row.team)) throw new Error('Feed card scope is invalid');
  const link=sourceUrl(row.sourceUrl);
  if (!['sportscardspro.com','www.sportscardspro.com'].includes(link.hostname) || !link.pathname.startsWith('/game/basketball-cards-')) throw new Error('Card source is invalid');
  if (row.releaseDate<cutoff(date) || row.releaseDate>date) return null;
  const price = key => {
    const value = row.prices?.[key];
    if (value==null) return null;
    if (!Number.isSafeInteger(value) || value<0) throw new Error('Prices must use nonnegative USD cents');
    return value;
  };
  link.search='';
  link.hash='';
  const image=row.image ? sourceUrl(row.image) : null;
  if (image) {
    image.search='';
    image.hash='';
  }
  return {...row,teamName:teams[row.team],playerZh:String(row.playerZh || '').slice(0,120),parallel:String(row.parallel || '').slice(0,120),
    rookie:row.rookie===true ? 1:0,image:image?.href??null,sourceUrl:link.href,raw:price('raw'),grade9:price('grade9'),psa10:price('psa10')};
}
