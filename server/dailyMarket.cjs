"use strict";
// Yahoo daily adjusted closes + daily spot FX in one base currency.
// All prices as-of a common calendar date, never a future quote.
const YahooFinance=require('yahoo-finance2').default;
const yahoo=new YahooFinance();
const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
const iso=x=>new Date(x).toISOString().slice(0,10);
const shift=(day,n)=>iso(new Date(Date.parse(`${day}T00:00:00Z`)+n*86400000));
async function chart(symbol,from,to) {
  const r=await yahoo.chart(symbol,{period1:from,period2:to,interval:'1d'});
  assert(Array.isArray(r?.quotes)&&r.quotes.length,`${symbol} 無可用日行情`);
  return r;
}
function quoteMap(quotes,adjusted) {
  const out=new Map();
  for(const q of quotes) {
    if(!q?.date)continue;
    const value=adjusted?(q.adjclose??q.close):q.close;
    if(Number.isFinite(value)&&value>0)out.set(iso(q.date),value);
  }
  return out;
}
async function rateMap(from,to,start,end) {
  if(from===to)return {map:null,pair:'1',invert:false};
  for(const [sym,invert] of [[`${from}${to}=X`,false],[`${to}${from}=X`,true]]) {
    try {
      const response=await chart(sym,start,end);
      const map=quoteMap(response.quotes,false);
      if(map.size)return {map,pair:sym,invert};
    }catch(_){ /* alternate direction */ }
  }
  throw new Error(`缺少 ${from}→${to} 日匯率資料`);
}
function asOf(map,day,maxAge=10) {
  // Maps are small (max 15 assets over a typical few years). Efficient walk
  // via ordered dates, not future-filling.
  const dates=[...map.keys()].sort();
  let left=0,right=dates.length-1,idx=-1;
  while(left<=right){const mid=(left+right)>>1;if(dates[mid]<=day){idx=mid;left=mid+1}else right=mid-1;}
  if(idx<0)return null;
  const age=(Date.parse(day)-Date.parse(dates[idx]))/86400000;
  return age<=maxAge ? map.get(dates[idx]) : null;
}
async function loadDailyPrices({symbols,baseCurrency,records}) {
  assert(Array.isArray(records)&&records.length>0,'缺少回測月末');
  assert(Array.isArray(symbols)&&symbols.length>=2,'資產不足');
  const start=records[0].estimateDate, end=records.at(-1).holdDate;
  const period1=shift(start,-14),period2=shift(end,1);
  const base=String(baseCurrency||'TWD').toUpperCase();
  const assets=[];
  for(const symbol of symbols) {
    const r=await chart(symbol,period1,period2);
    const currency=String(r.meta?.currency||'').toUpperCase();
    assert(currency,`${symbol} 無報價幣別`);
    const stock=quoteMap(r.quotes,true);
    const fx=await rateMap(currency,base,period1,period2);
    assets.push({symbol,stock,fx});
  }
  // Trading-date union plus synthetic month-end calendar valuation snapshots.
  const dates=new Set(records.flatMap(r=>[r.estimateDate,r.holdDate]));
  for(const a of assets)for(const day of a.stock.keys())if(day>=start&&day<=end)dates.add(day);
  const sorted=[...dates].sort();
  const dailyPrices=[];
  for(const day of sorted) {
    const row=[];
    for(const asset of assets) {
      const stock=asOf(asset.stock,day,10);
      const f=asset.fx.map?asOf(asset.fx.map,day,10):1;
      assert(stock>0 && f>0,`日資料無法對齊：${day} ${asset.symbol}（股票或匯率缺漏）`);
      row.push(stock*(asset.fx.invert?1/f:f));
    }
    dailyPrices.push({date:day,values:row});
  }
  return {dailyPrices,meta:{source:'Yahoo Finance2 daily adjusted closes and daily spot FX',firstDate:start,lastDate:end,days:dailyPrices.length,baseCurrency:base,
    note:'跨市場採共同日曆 as-of 前值、最多 10 天；不使用未來報價。不同市場與匯率收盤時間並不完全同步。'}};
}
module.exports={loadDailyPrices};
