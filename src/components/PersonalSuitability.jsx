import React from 'react';
const colors={card:'#262626',border:'#404040',text:'#e5e7eb',muted:'#a3a3a3'};
const input={background:'#242428',color:colors.text,border:`1px solid ${colors.border}`,borderRadius:8,padding:9,width:'100%',boxSizing:'border-box'};
const pct=v=>Number.isFinite(v)?`${(v*100).toFixed(2)}%`:'—';
export function suitabilityAnalysis({dailyMDD,lossTolerancePct,emergencyCash,monthlyEssentialExpenses,investmentHorizonYears,nearTermFundsNeeded}){
  const tolerance=lossTolerancePct===''?null:Number(lossTolerancePct);
  const liquid=emergencyCash===''?null:Number(emergencyCash);
  const expenses=monthlyEssentialExpenses===''?null:Number(monthlyEssentialExpenses);
  const horizon=investmentHorizonYears===''?null:Number(investmentHorizonYears);
  const runway=Number.isFinite(liquid)&&Number.isFinite(expenses)&&liquid>=0&&expenses>0?liquid/expenses:null;
  const lossKnown=Number.isFinite(tolerance)&&tolerance>=0&&tolerance<=100;
  const breached=lossKnown&&Number.isFinite(dailyMDD)?Math.abs(dailyMDD)*100>tolerance+1e-9:null;
  const liquidityIssue=runway!==null?runway<6:null;
  const shortHorizon=horizon!==null?horizon<3:null;
  const needsMoney=nearTermFundsNeeded===true;
  const issues=[
    breached===true?'歷史日頻回撤超過自填最大可接受虧損':'',
    liquidityIssue===true?'必要支出預備金低於 6 個月（可自行調整參考門檻）':'',
    shortHorizon===true?'投資期限短於 3 年':'',
    needsMoney?'三年內另有重大資金需求':''
  ].filter(Boolean);
  const missing=[
    !lossKnown?'未填可接受虧損':'',!Number.isFinite(dailyMDD)?'未執行個人化日頻 MDD':''
  ].filter(Boolean);
  return {runway,breached,issues,missing,status:issues.length?'需注意':missing.length?'資料不足':runway===null||horizon===null?'已完成回撤比對（財務補充未填）':'未觸發已設定警示',warning:'僅依自填資料與歷史風險作透明警示，不代表投資適合度核准或未來損失上限。'};
}
export default function PersonalSuitability({value,onChange,personalDailyMDD}){
  const update=(k,v)=>onChange({...value,[k]:v});
  const score=suitabilityAnalysis({...value,dailyMDD:personalDailyMDD});
  const fields=[['lossTolerancePct','歷史最大可接受虧損（%）','0.1'],['emergencyCash','可動用緊急預備金（千元)','1000'],['monthlyEssentialExpenses','每月必要支出（千元）','1000'],['investmentHorizonYears','預計投資期限（年，選填）','0.5']];
  return <section style={{background:colors.card,border:`1px solid ${colors.border}`,borderRadius:12,padding:16,color:colors.text,marginTop:20}}>
    <h3 style={{marginTop:0}}>財務承受能力與歷史回撤適合度檢查</h3>
    <p style={{color:colors.muted,fontSize:13}}>以下財務資料全部選填，未填不會阻止個人化回測；不會從問卷自動推估。未提供財務資料時，只能進行有限的歷史回撤比較。</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12}}>
    {fields.map(([key,label,step])=><label key={key}>{label}<input style={input} type="number" min="0" step={step} value={value[key]} onChange={e=>update(key,e.target.value)} placeholder="尚未提供"/></label>)}
    </div>
    <label style={{display:'flex',gap:9,alignItems:'center',marginTop:15}}><input type="checkbox" checked={value.nearTermFundsNeeded} onChange={e=>update('nearTermFundsNeeded',e.target.checked)}/>三年內有重大資金需求</label>
    <p>必要支出預備金：<strong>{score.runway===null?'未提供（選填）':`${score.runway.toFixed(1)} 個月`}</strong>　|　個人日頻 MDD：<strong>{pct(personalDailyMDD)}</strong></p>
    <p>適合度旗標：<strong style={{color:score.issues.length?'#fbbf24':'#e5e7eb'}}>{score.status}</strong></p>
    {score.issues.map(s=><p key={s} style={{color:'#fbbf24'}}>⚠ {s}</p>)}
    {score.missing.length>0&&<p style={{color:colors.muted}}>尚待資料：{score.missing.join('、')}</p>}
    <p style={{color:colors.muted,fontSize:12}}>{score.warning}</p>
  </section>;
}
