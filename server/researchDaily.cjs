"use strict";
const YahooFinance=require("yahoo-finance2").default;
const yahoo=new YahooFinance();
const iso=v=>new Date(v).toISOString().slice(0,10);
const shift=(day,n)=>iso(new Date(Date.parse(day+"T00:00:00Z")+n*86400000));
async function chart(symbol,from,to){const r=await yahoo.chart(symbol,{period1:from,period2:to,interval:"1d"});if(!r?.quotes?.length)throw Error(symbol+" 日行情不足");return r;}
function mapQuotes(quotes,adj){const m=new Map();for(const q of quotes){if(!q.date)continue;const v=adj?(q.adjclose??q.close):q.close;if(Number.isFinite(v)&&v>0)m.set(iso(q.date),v)}return m;}
async function fx(from,to,start,end){if(from===to)return {map:null,pair:"1",invert:false};for(const [pair,invert] of [[from+to+"=X",false],[to+from+"=X",true]]){try{const m=mapQuotes((await chart(pair,start,end)).quotes,false);if(m.size)return {map:m,pair,invert}}catch(_){}}throw Error("缺少 "+from+"→"+to+" 的日匯率資料");}
function lastAsOf(map,day,ageMax){let found=null;for(const [d,v] of map){if(d<=day&&(!found||d>found[0]))found=[d,v];}return found&&(Date.parse(day)-Date.parse(found[0]))/86400000<=ageMax?found[1]:null;}
async function loadResearchDaily({symbols,startDate,endDate,baseCurrency}){
 const base=String(baseCurrency).toUpperCase();if(!["TWD","USD","JPY","EUR","GBP"].includes(base))throw Error("不支援的幣別");
 const today=iso(new Date());const finish=endDate>today?today:endDate;if(startDate>=finish)throw Error("需要已完成的歷史日期");
 const from=shift(startDate,-14),to=shift(finish,1),assets=[];
 for(const symbol of symbols){const r=await chart(symbol,from,to);const currency=String(r.meta?.currency||"").toUpperCase();if(!currency)throw Error(symbol+" 缺少幣別");assets.push({symbol,currency,stock:mapQuotes(r.quotes,true),fx:await fx(currency,base,from,to)});}
 // First-symbol trading calendar; all other markets are as-of aligned, no future quote.
 const days=[...assets[0].stock.keys()].filter(d=>d>=startDate&&d<=finish).sort();const aligned={};for(const a of assets)aligned[a.symbol]=[];
 for(const day of days){const row=[];for(const a of assets){const p=lastAsOf(a.stock,day,10),f=a.fx.map?lastAsOf(a.fx.map,day,10):1;if(!(p>0&&f>0)){row.length=0;break}row.push(p*(a.fx.invert?1/f:f))}if(row.length!==assets.length)continue;assets.forEach((a,i)=>aligned[a.symbol].push({date:day,price:row[i]}));}
 if(aligned[symbols[0]].length<20)throw Error("共同日資料不足 20 日，請延長區間或檢查標的");
 return {dailyBySym:aligned,meta:{source:"IRPA Yahoo Finance2 + spot FX",baseCurrency:base,firstDate:aligned[symbols[0]][0].date,lastDate:aligned[symbols[0]].at(-1).date,days:aligned[symbols[0]].length,assets:assets.map(a=>({symbol:a.symbol,currency:a.currency,fxPair:a.fx.pair})),note:"日調整收盤價按同一基準幣別換算；跨市場休市前值補齊（最多10日），無前視；未考慮不同市場收盤時差及交易費用。"}};
}
module.exports={loadResearchDaily};
