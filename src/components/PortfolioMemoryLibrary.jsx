import React, {useEffect,useMemo,useRef,useState} from 'react';
import {STORE_KEY,STORE_EVENT,pct,validateImport} from '../lib/portfolioMemory.mjs';
import {DEFAULT_WEIGHTS,cohortsOf,rankCohort,weightError,holdoutStatus} from '../lib/portfolioRanking.mjs';

const panel={background:'#24242b',color:'#e5e7eb',border:'1px solid #454552',borderRadius:12,padding:16,marginTop:16};
const btn={background:'#343a51',color:'#fff',border:'1px solid #727e99',padding:'7px 12px',borderRadius:8,cursor:'pointer'};
const th={textAlign:'right',padding:'8px',borderBottom:'1px solid #545463',whiteSpace:'nowrap'};
const td={...th,borderBottom:'1px solid #3b3b47'};
const fmt=n=>typeof n==='number' && Number.isFinite(n)?n.toFixed(2):'—';
function load(){try{return validateImport(JSON.parse(localStorage.getItem(STORE_KEY)||'[]'));}catch{return [];}}
const limitsTip='資料必須具備已填的回撤容忍上限且通過月頻 MDD 限制。其他未能從資料驗證的權重與風險限制不視為已通過。';
export default function PortfolioMemoryLibrary({visible, personalBacktest,personalResult,sharedSettings,suitability}){
  const [history,setHistory]=useState(load);
  const [weights,setWeights]=useState({...DEFAULT_WEIGHTS});
  const [filter,setFilter]=useState('all');
  const [viewMode,setViewMode]=useState('explore');
  const [scenarioLimit,setScenarioLimit]=useState('');
  const [cohortKey,setCohortKey]=useState('');
  const [message,setMessage]=useState('');
  const fileInput=useRef(null);
  useEffect(()=>{const refresh=()=>setHistory(load());window.addEventListener(STORE_EVENT,refresh);window.addEventListener('storage',refresh);return ()=>{window.removeEventListener(STORE_EVENT,refresh);window.removeEventListener('storage',refresh);};},[]);
  function persist(updater){setHistory(old=>{const now=load();const next=updater(now);try{localStorage.setItem(STORE_KEY,JSON.stringify(next));}catch{setMessage('儲存空間不足，請先匯出 JSON 備份。');return old;}return next;});}
  const selected=useMemo(()=>history.filter(r=>filter==='all'||r.group===filter),[history,filter]);
  const groups=useMemo(()=>[...new Set(history.map(x=>x.group))].sort(),[history]);
  // Exploratory view admits records whose loss limit was not entered. Failures never become eligible.
  // A what-if limit is for present-day screening; it does not rewrite stored test inputs.
  const hypothetical = scenarioLimit.trim()==='' ? null : Number(scenarioLimit);
  const hypotheticallyValid = Number.isFinite(hypothetical)&&hypothetical>0&&hypothetical<=100;
  const candidates=useMemo(()=>selected.map(r=>{
    if(viewMode==='explore') return r;
    if(viewMode==='formal') return r;
    if(!hypotheticallyValid || !Number.isFinite(r.monthlyMDD))return {...r,status:'unverified'};
    return {...r,status:Math.abs(r.monthlyMDD)<=hypothetical/100?'pass':'fail',lossLimitPct:hypothetical};
  }),[selected,viewMode,scenarioLimit,hypotheticallyValid]);
  const cohorts=useMemo(()=>cohortsOf(candidates,viewMode==='explore'),[candidates,viewMode]);
  const active=cohorts.find(x=>x.key===cohortKey)||cohorts[0];
  const ranking=useMemo(()=>rankCohort(active?.rows||[],weights),[active,weights]);
  const first=ranking.ranked[0];
  const riskWinner=active?.rows?.length>1 ? [...active.rows].sort((a,b)=>b.monthlyMDD-a.monthlyMDD)[0]:null;
  const growthWinner=active?.rows?.filter(x=>Number.isFinite(x.cagr)).sort((a,b)=>b.cagr-a.cagr)[0];
  function exportAll(){const blob=new Blob([JSON.stringify({version:2,exportedAt:new Date().toISOString(),records:history},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='IRPA_portfolio_memory.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function importAll(e){const f=e.target.files?.[0];if(!f)return;try{const parsed=JSON.parse(await f.text());const incoming=validateImport(parsed.records??parsed);persist(old=>{const ids=new Set(old.map(x=>x.id));const fingerprints=new Set(old.map(x=>x.fingerprint));return [...old,...incoming.filter(x=>!ids.has(x.id)&&!fingerprints.has(x.fingerprint))];});setMessage(`匯入檢查完成，共讀取 ${incoming.length} 筆`);}catch(err){setMessage('匯入失敗：'+err.message);}finally{e.target.value='';}}
  if(!visible)return null;
  return <section style={panel} aria-label="IRPA 多股票 ETF 配置記憶與複合評分">
    <h3 style={{margin:'0 0 8px'}}>第五頁｜股票／ETF 組合記憶庫與複合評分</h3>
    <p style={{color:'#c5cada'}}>每次完成個人化 Rolling 回測，自動保存一筆歷史測試。同一組標的在每個可比較條件群中，先取符合已知限制且月頻 MDD 最佳的一筆；再比較不同股票／ETF 組合，而不是讓 HRP、GMV 等策略互相競賽。</p>
    <div style={{display:'flex',gap:9,alignItems:'center',flexWrap:'wrap'}}>
      <button type="button" style={btn} disabled={!history.length} onClick={exportAll}>匯出 JSON 備份</button>
      <button type="button" style={btn} onClick={()=>fileInput.current?.click()}>匯入歷史紀錄</button>
      <input ref={fileInput} type="file" accept=".json,application/json" style={{display:'none'}} onChange={importAll}/>
      <label>股票／ETF 組合 <select value={filter} onChange={e=>{setFilter(e.target.value);setCohortKey('');}} style={{background:'#242b3c',color:'#fff',padding:8}}><option value="all">全部</option>{groups.map(g=><option key={g} value={g}>{g.replaceAll('|',' + ')}</option>)}</select></label>
    </div>
    {message && <p role="status" style={{color:'#f7d787'}}>{message}</p>}
    <div style={{padding:12,margin:'14px 0',border:'1px solid #67748f',borderRadius:9,background:'#1d293b'}}>
      <strong>排名方式</strong>
      <div style={{display:'flex',gap:14,flexWrap:'wrap',marginTop:8}}>
        <label><input type="radio" name="ranking-view" checked={viewMode==='explore'} onChange={()=>setViewMode('explore')}/> 歷史績效探索（允許未填虧損上限）</label>
        <label><input type="radio" name="ranking-view" checked={viewMode==='formal'} onChange={()=>setViewMode('formal')}/> 原始風險限制已驗證</label>
        <label><input type="radio" name="ranking-view" checked={viewMode==='scenario'} onChange={()=>setViewMode('scenario')}/> 模擬虧損上限</label>
      </div>
      {viewMode==='scenario'&&<label style={{display:'block',marginTop:9}}>情境最大可接受月頻回撤（%）： <input type="number" min="0.01" max="100" step="0.5" value={scenarioLimit} onChange={e=>setScenarioLimit(e.target.value)} style={{width:90,padding:7,background:'#252a37',color:'#fff'}}/>{!hypotheticallyValid&&<span style={{color:'#fbc49b'}}> 請填 0～100 的有效數值</span>}</label>}
      <p style={{fontSize:12,color:'#b8c9df',marginBottom:0}}>探索排名不等於符合個人可承受損失；情境篩選不更改歷史儲存紀錄，也不能取代逐月持倉與獨立保留期間驗證。</p>
    </div>
    <p>累積 <b>{history.length}</b> 筆歷史測試、<b>{groups.length}</b> 組標的。可比較條件群：<b>{cohorts.length}</b> 組。</p>
    {viewMode==='explore'&&!!history.length&&<p style={{color:'#f4d08a'}}>目前為歷史績效探索，未填最大可接受虧損的紀錄也可比較；名次只代表歷史表現，不代表已通過個人適合度。</p>}
    {!history.length && <p style={{color:'#f7d787'}}>目前無紀錄。請在第三頁完成個人最適配置，再到第四頁重新執行「個人化 Rolling」回測；成功時會立即儲存。舊版回測（安裝之前的）不會自動補登。</p>}
    {!!cohorts.length && <div style={{margin:'12px 0'}}><label>比較基準：<select value={active?.key||''} onChange={e=>setCohortKey(e.target.value)} style={{background:'#242b3c',color:'#fff',padding:9,maxWidth:'100%'}}>{cohorts.map((c,i)=><option value={c.key} key={c.key}>條件群 {i+1}｜{c.rows.length} 組｜{c.rows[0]?.startDate} 至 {c.rows[0]?.endDate}｜{c.rows[0]?.currency}｜{c.rows[0]?.mode}｜{c.rows[0]?.windowMonths} 月視窗</option>)}</select></label><p style={{fontSize:12,color:'#acb4c8'}}>不同回測期間、視窗、幣別、投入方式或策略不能放在同一場排名。每個條件群獨立選拔。</p></div>}
    <fieldset style={{border:'1px solid #555868',borderRadius:9,padding:12}}>
      <legend><b>複合評分權重</b></legend>
      <div style={{display:'flex',gap:13,flexWrap:'wrap'}}>{[['mdd','月頻 MDD'],['calmar','Calmar'],['sharpe','Sharpe'],['cagr','CAGR']].map(([key,label])=><label key={key} style={{display:'flex',alignItems:'center',gap:5}}>{label}<input type="number" aria-label={`${label} 權重`} min="0" max="100" step="5" value={weights[key]} onChange={e=>setWeights(w=>({...w,[key]:e.target.value===''?NaN:Number(e.target.value)}))} style={{width:58,padding:7,background:'#292e40',color:'#fff',border:'1px solid #687187',borderRadius:5}}/>%</label>)}</div>
      <div style={{display:'flex',gap:8,alignItems:'center',marginTop:9,flexWrap:'wrap'}}><button type="button" style={btn} onClick={()=>setWeights({...DEFAULT_WEIGHTS})}>還原 35／30／20／15</button><span style={{color:weightError(weights)?'#ffb1a8':'#b5e6c8'}}>{weightError(weights)||'權重合計 100%，可進行排名'}</span></div>
      <p style={{fontSize:12,color:'#adb8ce'}}>分數計算：在同條件、符合限制且具有必要指標的候選組合內，各指標以含同分處理的百分位轉換為 0–100 分，再依權重加總。Calmar = CAGR ÷ |月頻 MDD|（代理衡量）。MDD 與 Calmar 有重疊風險權重，請審慎解讀。</p>
    </fieldset>
    {active?.rows?.length===1&&<p style={{color:'#f7d787'}}>此條件群只有一組合格標的，無法產生跨組冠軍。</p>}
    {!!history.length && !cohorts.length && <p style={{color:'#f7d787'}}>已保存 {history.length} 筆，但目前篩選條件下沒有可比較紀錄。可切換「歷史績效探索」或輸入情境回撤上限。</p>}
    {!cohorts.length&&history.length>0&&<p style={{color:'#f7d787'}}>此模式尚無符合條件的紀錄。{viewMode==='formal'?limitsTip:'請檢查股票組合、回測期間與情境限制。'}</p>}
    {ranking.reason&&<p style={{color:'#f7d787'}}>{ranking.reason}</p>}
    {!!ranking.excluded?.length&&<p style={{color:'#f7d787'}}>有 {ranking.excluded.length} 組缺少啟用的必要指標，未計入複合排名（不擅自補零）：{ranking.excluded.map(x=>`${x.record.label}：${x.missing.join('、')}`).join('；')}</p>}
    {active?.rows?.length===1&&<p style={{color:'#b5e6c8'}}>目前已有 1 組可展示候選：{active.rows[0].label}（月頻 MDD {pct(active.rows[0].monthlyMDD)}）。新增第二組且回測條件一致後可進行正式的跨組複合排名。</p>}
    {first&&<div style={{border:'1px solid #4b856f',borderRadius:9,background:'#1c3932',padding:13,marginTop:13}}><strong>{viewMode==='formal'?'🏆 已知回撤限制下的歷史第一名：':'🏆 歷史績效暫定第一名：'}{first.record.label}</strong><p style={{margin:'7px 0'}}>綜合分數 {fmt(first.score)}／100｜月頻 MDD {pct(first.record.monthlyMDD)}｜CAGR {pct(first.metric.cagr)}｜Sharpe {fmt(first.metric.sharpe)}</p><p style={{fontSize:12,margin:0,color:'#c6d8d2'}}>{holdoutStatus(first.record)}。目前為歷史回測選拔結果，未經獨立保留期間驗證不標示「正式推薦」。</p></div>}
    {active?.rows?.length>=2&&<div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:11}}><span style={{background:'#35384a',borderRadius:7,padding:9}}>最低回撤冠軍：<b>{riskWinner?.label}</b>（{pct(riskWinner?.monthlyMDD)}）</span>{growthWinner&&<span style={{background:'#35384a',borderRadius:7,padding:9}}>最高成長冠軍：<b>{growthWinner.label}</b>（{pct(growthWinner.cagr)}）</span>}</div>}
    {!!ranking.ranked.length&&<div style={{overflowX:'auto',marginTop:14}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}><thead><tr>{['名次','候選股票／ETF 組合','綜合分','月頻 MDD','Calmar','Sharpe','CAGR','保留期間'].map(v=><th key={v} style={th}>{v}</th>)}</tr></thead><tbody>{ranking.ranked.map((x,i)=><tr key={x.record.id} style={{background:i===0?'#264437':'transparent'}}><td style={td}>{i+1}</td><td style={{...td,textAlign:'left'}}>{x.record.label}</td><td style={td}><b>{fmt(x.score)}</b></td><td style={td}>{pct(x.metric.mdd)}</td><td style={td}>{fmt(x.metric.calmar)}</td><td style={td}>{fmt(x.metric.sharpe)}</td><td style={td}>{pct(x.metric.cagr)}</td><td style={td}>{holdoutStatus(x.record)}</td></tr>)}</tbody></table></div>}
    <details style={{marginTop:15}}><summary style={{cursor:'pointer'}}>所有歷史測試紀錄（{selected.length} 筆，包含不合格與未驗證）</summary><div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}><thead><tr>{['保存時間','股票／ETF','月頻 MDD','CAGR','Sharpe','限制','期間','操作'].map(v=><th key={v} style={th}>{v}</th>)}</tr></thead><tbody>{[...selected].reverse().map(r=><tr key={r.id}><td style={td}>{r.savedAt?.slice(0,16).replace('T',' ')}</td><td style={td}>{r.label}</td><td style={td}>{pct(r.monthlyMDD)}</td><td style={td}>{pct(r.cagr??r.annualReturn)}</td><td style={td}>{fmt(r.sharpe)}</td><td style={td}>{r.status==='pass'?'已知回撤限制通過':r.status==='fail'?'回撤超限':'限制未驗證'}</td><td style={td}>{r.startDate}～{r.endDate}</td><td style={td}><button type="button" style={btn} onClick={()=>{if(window.confirm('確定刪除這筆歷史測試？'))persist(h=>h.filter(x=>x.id!==r.id));}}>刪除</button></td></tr>)}</tbody></table></div></details>
    <p style={{fontSize:12,color:'#aeb8cb',marginBottom:0}}>驗證範圍：本模組僅能由現有數據核對月頻回撤容忍度；權重上限與其他限制的完整逐月核驗仍需完整持倉紀錄。第三頁靜態權重只供參考，Rolling 績效來自動態權重。資料保存在目前瀏覽器，請定期匯出 JSON；若要做正式投資推薦，尚須獨立保留期間驗證和人工適合度審查。</p>
  </section>;
}
