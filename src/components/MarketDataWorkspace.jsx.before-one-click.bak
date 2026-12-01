import { useState } from 'react';

const inputStyle={width:'100%',boxSizing:'border-box',padding:10,background:'#242428',color:'#f5f5f5',border:'1px solid #404040',borderRadius:8};
const cell={padding:10,borderBottom:'1px solid #404040',textAlign:'right'};
const f=(n,d=2)=>Number.isFinite(n)?Number(n).toFixed(d):'—';
const pc=n=>Number.isFinite(n)?f(n*100)+'%':'—';
const dateOffset=years=>{let d=new Date();d.setFullYear(d.getFullYear()-years);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};

export default function MarketDataWorkspace({onResult,sharedSettings,onSharedSettingsChange}){
 const symbols=sharedSettings.symbols, start=sharedSettings.startDate, end=sharedSettings.endDate, currency=sharedSettings.baseCurrency, rf=sharedSettings.riskFreePct;
 const update=(key,value)=>onSharedSettingsChange(prev=>({...prev,[key]:value}));
 const setSymbols=v=>update('symbols',v),setStart=v=>update('startDate',v),setEnd=v=>update('endDate',v),setCurrency=v=>update('baseCurrency',v),setRf=v=>update('riskFreePct',v);
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState(null);
 const [error,setError]=useState('');
 async function load(){
  setBusy(true);setError('');setResult(null);onResult?.(null);
  try{
   const list=symbols.toUpperCase().split(/[,，\s]+/).filter(Boolean);
   if(list.length<2||list.length>30||new Set(list).size!==list.length)throw Error('請輸入 2～30 檔不重複資產');
   if(!start||!end||start>=end)throw Error('日期區間不正確');
   const resp=await fetch('/api/portfolio/real',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbols:list,startDate:start,endDate:end,baseCurrency:currency,riskFreeRate:Number(rf)/100})});
   const raw=await resp.text();let json;try{json=JSON.parse(raw)}catch{throw Error(`市場 API 回應格式錯誤（HTTP ${resp.status}）`)}
   if(!resp.ok||json.success===false)throw Error(json.error||`HTTP ${resp.status}`);
   if(!Array.isArray(json.market?.assets))throw Error('市場 API 缺少 market.assets');
   setResult(json);onResult?.(json);
  }catch(e){setError(e.message||String(e))}finally{setBusy(false)}
 }
 const m=result?.market;
 const assets=m?.assets||[];
 const labels=assets.map(a=>a.name||a.symbol||'資產');
 const matrix=(title,values,fmt)=>Array.isArray(values)&&values.length>0?<section style={{marginTop:18}}><h3>{title}</h3><div style={{overflowX:'auto'}}><table style={{borderCollapse:'collapse',width:'100%'}}><thead><tr><th style={cell}>資產</th>{labels.map((l,i)=><th key={i} style={cell}>{l}</th>)}</tr></thead><tbody>{values.map((row,i)=><tr key={i}><td style={{...cell,textAlign:'left'}}>{labels[i]}</td>{row.map((n,j)=><td key={j} style={cell}>{fmt(n)}</td>)}</tr>)}</tbody></table></div></section>:null;
 return <section style={{background:'#15151b',color:'#e5e7eb',padding:18,border:'1px solid #404040',borderRadius:12}}>
  <h2>核心市場資料分析｜Yahoo Finance</h2>
  <p style={{color:'#a3a3a3'}}>此區直接使用 IRPA 後端 <code>/api/portfolio/real</code>，支援基準幣別、歷史調整收盤價，以及與第三分頁可共用的年化風險資料。進階研究模組已改為同一 IRPA 後端 Yahoo Finance2 行情來源；月頻核心模型與進階日資料仍可能因交易日對齊方式而有差異。</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12}}>
   <label style={{gridColumn:'1/-1'}}>股票與 ETF 代號<textarea rows={2} style={inputStyle} value={symbols} onChange={e=>setSymbols(e.target.value)}/></label>
   <label>開始日期<input style={inputStyle} type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
   <label>結束日期<input style={inputStyle} type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
   <label>基準幣別<select style={inputStyle} value={currency} onChange={e=>setCurrency(e.target.value)}>{['TWD','USD','JPY','EUR','GBP'].map(c=><option key={c}>{c}</option>)}</select></label>
   <label>年化無風險利率（%）<input style={inputStyle} type="number" value={rf} step="0.1" onChange={e=>setRf(e.target.value)}/></label>
  </div>
  <button type="button" disabled={busy} onClick={load} style={{marginTop:14,padding:'11px 20px',borderRadius:8,border:0,background:'#2563eb',color:'#fff',cursor:'pointer'}}>{busy?'取得市場資料中…':'取得核心市場資料'}</button>
  {error&&<p role="alert" style={{color:'#fca5a5'}}>市場資料失敗：{error}</p>}
  {m&&<div style={{marginTop:20}}>
   <h3>市場資料摘要</h3>
   <p>資產數：{assets.length}；基準幣別：{m.baseCurrency||currency}；資料期間：{m.actualStartDate||'—'} ～ {m.actualEndDate||'—'}；共同交易日：{m.tradingDays??'—'}</p>
   <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['資產','年化報酬','年化波動率','其他來源資料'].map(s=><th key={s} style={cell}>{s}</th>)}</tr></thead><tbody>{assets.map((a,i)=><tr key={i}><td style={{...cell,textAlign:'left'}}>{labels[i]}</td><td style={cell}>{pc(a.annualReturn??a.expectedReturn??a.meanReturn)}</td><td style={cell}>{pc(a.annualVolatility??a.volatility??a.risk)}</td><td style={cell}>{a.currency||'以共同基準幣別估計'}</td></tr>)}</tbody></table></div>
   {matrix('相關係數矩陣',m.correlation,n=>f(n,3))}
   {matrix('年化共變異數矩陣',m.covariance,n=>f(n,5))}
   <p style={{color:'#a3a3a3',fontSize:12}}>年化均值、波動與共變異數為歷史樣本估計；行情可能存在交易日對齊、資料缺漏與匯率換算差異，並非未來報酬預測。</p>
  </div>}
 </section>
}
