/** IRPA incremental Yahoo-to-Render sync. Runs on original Windows IRPA with yahoo-finance2 v4. */
const MS_DAY = 86400000;
const DEFAULT_SERVER = 'https://irpa-studio.onrender.com';
function parseArgs(argv){
  const out={};
  for(let i=0;i<argv.length;i++){
    if(!argv[i].startsWith('--'))throw Error(`Invalid argument: ${argv[i]}`);
    const key=argv[i].slice(2), val=argv[++i];
    if(!['symbols','from','to','server'].includes(key)||!val||val.startsWith('--'))throw Error(`Invalid --${key}`);
    out[key]=val;
  }
  return out;
}
function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function shift(date,days){return new Date(Date.parse(date+'T00:00:00Z')+days*MS_DAY).toISOString().slice(0,10);}
function lastCompletedUsSessionDate(now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
  let day=`${parts.year}-${parts.month}-${parts.day}`;
  if(Number(parts.hour)*60+Number(parts.minute)<16*60+30)day=shift(day,-1);
  while([0,6].includes(new Date(day+'T12:00:00Z').getUTCDay()))day=shift(day,-1);
  return day; // Exchange holidays still need last returned real quote inspection.
}
async function requestJson(url, init){
  const r=await fetch(url,{...init,signal:AbortSignal.timeout(60000)});
  const raw=await r.text();let data;
  try{data=JSON.parse(raw);}catch{throw Error(`HTTP ${r.status} 回傳非 JSON`);}
  if(!r.ok)throw Error(`HTTP ${r.status}: ${data.error||data.message||'請求失敗'}`);
  return data;
}
function normalize(quotes,from,to){
  const map=new Map();let unadjusted=0;
  for(const q of quotes||[]){
    const d=new Date(q?.date);if(!Number.isFinite(d.getTime()))continue;
    const date=d.toISOString().slice(0,10);
    if(date<from||date>to)continue;
    const adj=Number(q.adjclose),close=Number(q.close);
    const adjusted=Number.isFinite(adj)&&adj>0;
    const price=adjusted?adj:close;
    if(!Number.isFinite(price)||price<=0)continue;
    if(!adjusted)unadjusted++;
    map.set(date,{date,price,volume:Number.isFinite(q.volume)&&q.volume>=0?q.volume:0});
  }
  return {rows:[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)),unadjusted};
}
function choosePrior(ranges,from,to){return (ranges||[]).filter(r=>r.from===from&&r.to<to).sort((a,b)=>b.to.localeCompare(a.to))[0]||null;}
async function main(){
  const args=parseArgs(process.argv.slice(2));
  const token=process.env.IRPA_ACCESS_TOKEN;
  if(!token)throw Error('先在 PowerShell 設定 IRPA_ACCESS_TOKEN');
  const server=(args.server||DEFAULT_SERVER).replace(/\/$/,'');
  if(!/^https:\/\/[^/]+$/.test(server)&&!/^http:\/\/localhost(?::\d+)?$/.test(server))throw Error('僅接受 HTTPS URL 或 localhost');
  const from=args.from||'2020-01-01',to=args.to||lastCompletedUsSessionDate();
  if(!validDate(from)||!validDate(to)||from>=to||to>lastCompletedUsSessionDate())throw Error(`日期無效或最新交易日尚未收盤；目前允許的上限 ${lastCompletedUsSessionDate()}`);
  const symbols=[...new Set((args.symbols||'AAPL,QQQ').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean))];
  if(!symbols.length||symbols.length>20||symbols.some(x=>!/^[A-Z0-9.^=_-]{1,24}$/.test(x)))throw Error('請指定 1~20 個代號');
  const YahooFinance=require('yahoo-finance2').default;
  const yahoo=new YahooFinance();let success=0;
  const headers={Authorization:`Bearer ${token}`};
  console.log(`Render: ${server} | ${from} ~ ${to} | ${symbols.join(', ')}`);
  for(const ticker of symbols){
    try{
      const query=new URLSearchParams({ticker,from,to});
      const status=await requestJson(`${server}/api/market/cache-status?${query}`,{headers});
      if(status.cache?.exists){console.log(`[略過] ${ticker} 已有涵蓋日期的行情（${status.cache.rows} 筆）`);success++;continue;}
      const prior=choosePrior(status.cache?.availableImportRanges,from,to);
      if(!prior){console.log(`[缺少基礎行情] ${ticker} 無 ${from} 起始的匯入紀錄；先執行原本 sync-from-local.cjs 完整匯入`);continue;}
      const overlapStart=shift(prior.to,-10);
      console.log(`[增量下載] ${ticker}: ${overlapStart} ~ ${to} (已保存至 ${prior.to})`);
      const chart=await yahoo.chart(ticker,{period1:new Date(overlapStart+'T00:00:00Z'),period2:new Date(shift(to,1)+'T00:00:00Z'),interval:'1d'});
      const {rows,unadjusted}=normalize(chart?.quotes,overlapStart,to);
      if(!rows.length)throw Error('這段期間尚無完整可用的日線');
      if(rows.at(-1).date<=prior.to){console.log(`[無新交易日] ${ticker} 最新可用日期 ${rows.at(-1).date}`);success++;continue;}
      if(unadjusted)console.warn(`[警告] ${ticker} 有 ${unadjusted} 筆未提供調整收盤價，已暫用 close；須確認總報酬計算`);
      const result=await requestJson(`${server}/api/market/import`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({ticker,from,to,incremental:true,rows})});
      if(!result.imported?.incremental||result.imported?.rows<status.cache?.rows)throw Error('後端沒有正確回傳合併資訊，請確認已部署增量修補');
      console.log(`[合併成功] ${ticker} ${result.imported.rows} 筆 | ${result.imported.firstDate} ~ ${result.imported.lastDate} | 基礎區間截止 ${result.imported.mergedFrom}`);
      success++;
    }catch(e){console.error(`[失敗] ${ticker}: ${e.message}`);}
  }
  console.log(`完成 ${success}/${symbols.length}。請再到網路版做資料庫預檢及回測。`);
  if(success!==symbols.length)process.exitCode=2;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={parseArgs,validDate,shift,lastCompletedUsSessionDate,normalize,choosePrior};
