import React from "react";
import {uniqueSymbols, resolveManualWeights, checkSingleAssetCap} from "../lib/manualWeights.mjs";
const css={background:"#242428",border:"1px solid #404040",color:"#e5e7eb",borderRadius:8,padding:9,width:"100%",boxSizing:"border-box"};
export const normalizeSymbols = uniqueSymbols;
export default function SharedResearchControls({settings,onChange}) {
 const names=uniqueSymbols(settings.symbols);
 const resolved=resolveManualWeights(names,settings.weights||{});
 const capWarning=resolved.valid?checkSingleAssetCap(resolved,settings.maxWeightPct):null;
 const update=(key,value)=>onChange(prev=>({...prev,[key]:value}));
 const clearOverrides=()=>onChange(prev=>({...prev,weights:{}}));
 return <section style={{background:"#202027",color:"#e5e7eb",border:"1px solid #45454c",borderRadius:12,padding:15,marginBottom:16}}>
  <h3 style={{margin:"0 0 7px"}}>共用研究設定｜五分頁同步</h3>
  <p style={{fontSize:12,color:"#a3a3a3"}}>未指定權重時，自動採用 100% ÷ 標的數；有指定則保留指定值，其餘平均分配剩餘比例。各最佳化模型的權重仍由各模型計算。修改後請重新執行分析。</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(175px,1fr))",gap:10}}>
   <label style={{gridColumn:"1/-1"}}>股票／ETF 代號<input style={css} value={settings.symbols} onChange={e=>update("symbols",e.target.value)}/></label>
   <label>開始日期<input style={css} type="date" value={settings.startDate} onChange={e=>update("startDate",e.target.value)}/></label>
   <label>結束日期<input style={css} type="date" value={settings.endDate} onChange={e=>update("endDate",e.target.value)}/></label>
   <label>基準幣別<select style={css} value={settings.baseCurrency} onChange={e=>update("baseCurrency",e.target.value)}>{["TWD","USD","JPY","EUR","GBP"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>無風險利率（%）<input style={css} type="number" step="0.1" value={settings.riskFreePct} onChange={e=>update("riskFreePct",e.target.value)}/></label>
   <label>單檔上限（%）<input style={css} type="number" min="1" max="100" value={settings.maxWeightPct} onChange={e=>update("maxWeightPct",e.target.value)}/></label>
  </div>
  <h4 style={{marginBottom:8}}>共用手動目標權重 <button type="button" onClick={clearOverrides} style={{marginLeft:12,padding:"5px 10px",borderRadius:6,cursor:"pointer"}}>全部恢復等權重</button></h4>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:9}}>
   {names.map(sym=><label key={sym}>{sym}<input style={css} type="number" min="0" max="100" step="any" value={settings.weights?.[sym]??""} placeholder={resolved.valid?resolved.weights[sym].toFixed(4)+"%（自動）":"%"} onChange={e=>onChange(prev=>({...prev,weights:{...prev.weights,[sym]:e.target.value}}))}/></label>)}
  </div>
  {resolved.valid && <p style={{fontSize:13,color:"#c2e4ff"}}>實際配置：{names.map(sym=>sym+" "+resolved.weights[sym].toFixed(2)+"%").join(" ｜ ")}（{resolved.source==='equal-default'?'全部等權':resolved.source==='partial-auto-fill'?'未填部分平均補足':'手動指定'}）</p>}
  <p style={{fontSize:12,color:resolved.valid&&!capWarning?"#86efac":"#fbbf24"}}>{resolved.valid?`合計 ${resolved.total.toFixed(6)}%`:resolved.error}{capWarning?`；${capWarning}`:''}</p>
  <p style={{fontSize:12,color:"#a3a3a3"}}>手動等權與模型權重分開；如果僅 1 檔且單檔上限 50%，系統會提示衝突，不會私自變更限制。</p>
 </section>;
}
