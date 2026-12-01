import { useEffect, useState } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { personalizedPortfolio } from '../lib/riskUtility.mjs';

const C={page:'#15151b',card:'#262626',border:'#404040',text:'#f5f5f5',muted:'#a3a3a3',green:'#22c55e',blue:'#60a5fa',red:'#ef4444'};
const inp={background:'#262626',color:C.text,border:`1px solid ${C.border}`,borderRadius:8,padding:'9px 12px',boxSizing:'border-box',width:'100%'};
const percent=n=>Number.isFinite(n)?`${(n*100).toFixed(2)}%`:'—';
const number=(n,p=4)=>Number.isFinite(n)?n.toFixed(p):'—';
function Metric({label,value}){return <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:10,padding:14,minWidth:130,flex:1}}><div style={{color:C.muted,fontSize:13}}>{label}</div><strong style={{fontSize:22,color:C.text}}>{value}</strong></div>}
export default function PersonalUtilityPortfolio({riskProfile,marketResult,onAnalysis,sharedMaxWeightPct="50",onSharedMaxWeightPctChange}) {
  const [ce,setCE]=useState('140');
  const [referenceWealth,setReferenceWealth]=useState('200');
  const [volPct,setVolPct]=useState('35');
  const [calculated,setCalculated]=useState(null);
  const [error,setError]=useState('');
  useEffect(() => {
    // Shared cap changed in either tab; prior local result must not remain visible.
    setCalculated(null);
    setError('');
  }, [sharedMaxWeightPct]);
  const market=marketResult?.market;
  const data=marketResult?.data;
  const currentCE=Number.isFinite(Number(riskProfile?.ce))?Number(riskProfile?.ce):null;
  const [useQuestionnaire,setUseQuestionnaire]=useState(true);
  function calculate() {
    try {
      setError('');
      if(!market?.assets||!market?.covariance||!data)throw Error('請先在上方完成「多資產最適投資組合」的真實行情計算');
      if(useQuestionnaire && currentCE===null) throw Error('問卷尚未完成；請先完成第一分頁，或取消「使用問卷 CE」改成情境試算');
      const value=useQuestionnaire?currentCE:Number(ce);
      const output=personalizedPortfolio({assets:market.assets,covariance:market.covariance,riskFreeRate:Number(data.riskFreeRate??.03),ce:value,referenceWealth:Number(referenceWealth),maxWeight:Number(sharedMaxWeightPct)/100,volatilityLimit:Number(volPct)/100});
      const envelope={...output,source:{assets:market.assets.map(x=>x.name),actualStartDate:market.actualStartDate,actualEndDate:market.actualEndDate,baseCurrency:market.baseCurrency,sampleDays:market.tradingDays},profile:{useQuestionnaire,questionnaireConsistency:riskProfile?.inconsistent===true?'待複核':'未標記衝突'}};
      setCalculated(envelope);
      onAnalysis?.(envelope);
    } catch(e){setError(e.message);setCalculated(null);onAnalysis?.(null)}
  }
  const opt=calculated?.optimal;
  const points=calculated?.frontier?.map(p=>({risk:p.volatility*100,returnPercent:p.annualReturn*100}))||[];
  const optimalPoint=opt?[{risk:opt.volatility*100,returnPercent:opt.annualReturn*100}]:[];
  const txt={color:C.text};
  return <section style={{background:C.page,color:C.text,border:`1px solid ${C.border}`,borderRadius:12,padding:18,marginTop:24}}>
    <h2 style={{color:C.text}}>個人最適效用配置｜CE → A → 效率前緣</h2>
    <p style={{color:C.muted,lineHeight:1.7}}>使用上方已取得的 Yahoo 歷史行情、年化平均報酬與共變異數；不重複抓資料。CE 由 50% 得 0 萬／50% 得 200 萬的問卷賭局校準，採 CARA 假設，再以參考財富作局部風險係數換算。模型提供研究情境試算，並非正式理財建議。</p>
    <label style={{display:'flex',alignItems:'center',gap:8,marginBottom:12}}><input type="checkbox" checked={useQuestionnaire} onChange={e=>setUseQuestionnaire(e.target.checked)}/> 使用第一分頁問卷 CE（{currentCE===null?'尚無結果':`${currentCE} 萬元`}）</label>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(165px,1fr))',gap:12,marginBottom:14}}>
      {!useQuestionnaire&&<label>CE 情境值（萬元）<input style={inp} type="number" min="0" max="199.99" value={ce} onChange={e=>setCE(e.target.value)}/></label>}
      <label>參考財富（萬元）<input style={inp} type="number" min="1" value={referenceWealth} onChange={e=>setReferenceWealth(e.target.value)}/></label>
      <label>單檔風險資產權重上限（%）<input style={inp} type="number" min="1" max="100" value={sharedMaxWeightPct} onChange={e=>onSharedMaxWeightPctChange?.(e.target.value)}/></label>
      <label>年化波動率上限（%）<input style={inp} type="number" min="0.1" max="200" value={volPct} onChange={e=>setVolPct(e.target.value)}/></label>
    </div>
    <button onClick={calculate} type="button" style={{background:'#2563eb',border:0,borderRadius:8,color:'white',padding:'11px 20px',cursor:'pointer'}}>計算我的效用最適組合</button>
    {error&&<p role="alert" style={{color:'#fca5a5'}}>{error}</p>}
    {calculated&&<div style={{marginTop:20}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
        <Metric label="賭局風險溢酬 RP" value={`${number(calculated.calibration.riskPremium,2)} 萬元`}/>
        <Metric label="局部風險係數 A" value={calculated.calibration.boundaryCase === "CE_AT_LOWER_OUTCOME" ? "趨向 +∞（無有限值）" : number(calculated.calibration.localRelativeA,4)}/>
        <Metric label="最適風險資產比例" value={percent(opt.exposure)}/>
        <Metric label="保留無風險資產" value={percent(opt.cashWeight)}/>
        <Metric label="歷史年化組合報酬" value={percent(opt.annualReturn)}/>
        <Metric label="歷史年化波動率" value={percent(opt.volatility)}/>
      </div>
      {calculated.calibration.boundaryCase === 'CE_AT_LOWER_OUTCOME' && <p style={{color:'#fbbf24'}}>CE = 0 萬元屬於 CARA 的邊界情況：此配置為風險趨避趨向無限時的極限示意，並非可估得的有限風險係數，也不是個人化投資建議。</p>}
      <h3 style={txt}>個人最適點與風險資產效率前緣</h3>
      <div style={{width:'100%',height:340}}><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{top:16,right:20,bottom:18,left:4}}><CartesianGrid stroke="#414149" strokeDasharray="3 3"/><XAxis type="number" dataKey="risk" name="年化波動率" unit="%" tick={{fill:C.muted}} label={{value:'年化波動率 (%)',position:'insideBottom',offset:-8,fill:C.muted}}/><YAxis type="number" dataKey="returnPercent" name="年化報酬" unit="%" tick={{fill:C.muted}}/><Tooltip cursor={{strokeDasharray:'3 3'}} contentStyle={{background:C.card,color:C.text,border:`1px solid ${C.border}`}} formatter={v=>Number(v).toFixed(2)+'%'}/><Legend/><Scatter name="風險資產效率前緣（數值近似）" data={points} fill={C.blue} line lineType="joint" shape="circle"/><Scatter name="個人最適點（含無風險資產）" data={optimalPoint} fill={C.red} shape="star"/></ScatterChart></ResponsiveContainer></div>
      <p style={{color:C.muted,fontSize:12}}>紅色最適點包含現金（無風險資產），不一定落在僅含風險資產的藍色效率前緣上；不允許借款／放空。年化波動率上限不等於最大回撤容忍度。</p>
      <h3 style={txt}>個人化配置（含現金）</h3>
      <div style={{overflowX:'auto'}}><table style={{borderCollapse:'collapse',width:'100%',color:C.text}}><thead><tr><th style={{textAlign:'left',padding:10}}>資產</th><th style={{textAlign:'right',padding:10}}>最適總資產權重</th><th style={{textAlign:'right',padding:10}}>風險資產內權重</th></tr></thead><tbody>{calculated.market.assetNames.map((name,i)=><tr key={name} style={{borderTop:`1px solid ${C.border}`}}><td style={{padding:10}}>{name}</td><td style={{textAlign:'right',padding:10}}>{percent(opt.weights[i])}</td><td style={{textAlign:'right',padding:10}}>{percent(opt.riskAssetWeights[i])}</td></tr>)}<tr style={{borderTop:`1px solid ${C.border}`}}><td style={{padding:10}}>無風險資產（情境假設）</td><td style={{textAlign:'right',padding:10}}>{percent(opt.cashWeight)}</td><td style={{textAlign:'right',padding:10}}>—</td></tr></tbody></table></div>
      <p style={{color:C.muted,fontSize:13,lineHeight:1.7}}>{calculated.meta.warning}</p>
      <p style={{color:C.muted,fontSize:12}}>資料期間：{calculated.source.actualStartDate||'—'}～{calculated.source.actualEndDate||'—'}；基準幣別：{calculated.source.baseCurrency||'—'}；搜尋：90 個風險資產候選權重、風險資產曝險每 1% 掃描；已去除重複圖形點。{calculated.profile.useQuestionnaire?'來源：問卷 CE':'來源：CE 情境值（非問卷結果）'}</p>
    </div>}
  </section>;
}
