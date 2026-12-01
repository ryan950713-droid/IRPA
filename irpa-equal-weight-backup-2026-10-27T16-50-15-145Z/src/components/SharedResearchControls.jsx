import React from "react";
const css={background:"#242428",border:"1px solid #404040",color:"#e5e7eb",borderRadius:8,padding:9,width:"100%",boxSizing:"border-box"};
export const normalizeSymbols = raw => String(raw||"").toUpperCase().split(/[,，\s]+/).map(x=>x.trim()).filter(Boolean);
export default function SharedResearchControls({settings,onChange}) {
 const s=normalizeSymbols(settings.symbols);
 const update=(key,value)=>onChange(prev=>({...prev,[key]:value}));
 return <section style={{background:"#202027",color:"#e5e7eb",border:"1px solid #45454c",borderRadius:12,padding:15,marginBottom:16}}>
  <h3 style={{margin:"0 0 7px"}}>共用研究設定｜五分頁同步</h3>
  <p style={{fontSize:12,color:"#a3a3a3"}}>在此修改股票／ETF、期間、幣別、利率與手動配置；市場分析、最佳化與回測使用相同設定，Rolling 視窗預設 12 個月。改動後須重新執行分析，舊計算結果不代表新參數。</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(175px,1fr))",gap:10}}>
   <label style={{gridColumn:"1/-1"}}>股票／ETF 代號<input style={css} value={settings.symbols} onChange={e=>update("symbols",e.target.value)} /></label>
   <label>開始日期<input style={css} type="date" value={settings.startDate} onChange={e=>update("startDate",e.target.value)}/></label>
   <label>結束日期<input style={css} type="date" value={settings.endDate} onChange={e=>update("endDate",e.target.value)}/></label>
   <label>基準幣別<select style={css} value={settings.baseCurrency} onChange={e=>update("baseCurrency",e.target.value)}>{["TWD","USD","JPY","EUR","GBP"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>無風險利率（%）<input style={css} type="number" step="0.1" value={settings.riskFreePct} onChange={e=>update("riskFreePct",e.target.value)}/></label>
   <label>Rolling 視窗（月）<input style={css} type="number" min="3" max="120" step="1" value={settings.windowMonths ?? "12"} onChange={e=>update("windowMonths",e.target.value)}/></label>
   <label>單檔上限（%）<input style={css} type="number" min="1" max="100" value={settings.maxWeightPct} onChange={e=>update("maxWeightPct",e.target.value)}/></label>
  </div>
  <h4 style={{marginBottom:8}}>共用手動目標權重（總和應為 100%）</h4>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:9}}>
   {s.map((sym,i)=><label key={sym}>{sym}<input style={css} type="number" min="0" max="100" step="1" value={settings.weights[sym]??""} placeholder="%" onChange={e=>onChange(prev=>({...prev,weights:{...prev.weights,[sym]:e.target.value}}))}/></label>)}
  </div>
  <p style={{fontSize:12,color:Math.abs(s.reduce((t,x)=>t+Number(settings.weights[x]||0),0)-100)<1e-6?"#86efac":"#fbbf24"}}>權重合計：{s.reduce((t,x)=>t+Number(settings.weights[x]||0),0).toFixed(2)}%；僅供手動模擬，HRP／GMV／P／個人最佳化的「模型計算權重」另行標示，不能誤當成手動權重。</p>
 </section>;
}
