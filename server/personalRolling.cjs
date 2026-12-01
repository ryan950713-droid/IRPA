"use strict";
// IRPA E: personalized walk-forward optimizer and funded portfolio simulator.
// Never use hold-month returns to estimate hold-month weights.
const { xirr } = require('./cashflowEngine.cjs');
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const sum=a=>a.reduce((s,x)=>s+x,0);
const dot=(a,b)=>sum(a.map((x,i)=>x*b[i]));
const quad=(m,w)=>sum(w.map((x,i)=>x*dot(m[i],w)));
const avg=a=>sum(a)/a.length;
function estimateMoments(rows){
  const t=rows.length,n=rows[0].length;
  assert(t>=3,'個人 Rolling 視窗至少 3 個月');
  const m=Array.from({length:n},(_,j)=>avg(rows.map(r=>r[j])));
  const cov=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>
    12*sum(rows.map(r=>(r[i]-m[i])*(r[j]-m[j])))/(t-1)));
  return {mu:m.map(x=>x*12),cov};
}
const capProjection=(v,cap)=>{
  const n=v.length;
  if(n*cap<1-1e-9)throw Error('單檔權重上限不可行');
  if(n*cap<=1+1e-12)return Array(n).fill(1/n);
  let lo=Math.min(...v)-cap-1,hi=Math.max(...v)+1;
  for(let j=0;j<55;j++){
    const mid=(lo+hi)/2;
    if(sum(v.map(x=>Math.max(0,Math.min(cap,x-mid))))>1)lo=mid;else hi=mid;
  }
  const mid=(lo+hi)/2;
  return v.map(x=>Math.max(0,Math.min(cap,x-mid)));
};
function solveTradeoff(mu,cov,lambda,cap,start){
  const n=mu.length,L=Math.max(1e-7,...cov.map(r=>sum(r.map(Math.abs))));
  let w=capProjection(start||Array(n).fill(1/n),cap);
  let y=[...w],t=1;
  for(let k=0;k<650;k++){
    const grad=cov.map((r,i)=>dot(r,y)-lambda*mu[i]);
    const next=capProjection(y.map((v,i)=>v-grad[i]/L),cap);
    const d=Math.max(...next.map((v,i)=>Math.abs(v-w[i])));
    const t2=(1+Math.sqrt(1+4*t*t))/2;
    y=next.map((v,i)=>v+(t-1)/t2*(v-w[i]));w=next;t=t2;
    if(d<1e-9)break;
  }
  return w;
}
function pickPersonalWeights({mu,cov,riskFreeRate,A,maxWeight,volatilityLimit,boundary}){
  const n=mu.length;
  if(boundary)return {weights:Array(n).fill(0),cashWeight:1,estimatedVolatility:0,estimatedReturn:riskFreeRate};
  const candidates=[];
  const base=Array(n).fill(1/n);
  candidates.push(base);
  let prev=base;
  const covarianceScale=Math.max(1e-6,...cov.map(r=>sum(r.map(Math.abs))));
  const span=Math.max(0.01,Math.max(...mu)-Math.min(...mu));
  for(let k=0;k<=12;k++){
    const lambda=k===0?0:(covarianceScale/span)*Math.exp(-5+10*(k-1)/11);
    prev=solveTradeoff(mu,cov,lambda,maxWeight,prev);
    candidates.push([...prev]);
  }
  // Include fully invested capped high-return extreme (important for A <= 0).
  const order=mu.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v);
  const high=Array(n).fill(0);let left=1;
  for(const item of order){const x=Math.min(left,maxWeight);high[item.i]=x;left-=x;}
  candidates.push(high);
  const evaluated=[];
  let best={utility:-Infinity};
  for(const risky of candidates){
    const r=dot(mu,risky),variance=Math.max(0,quad(cov,risky));
    for(let j=0;j<=100;j++){
      const exposure=j/100;
      const volatility=Math.sqrt(variance)*exposure;
      if(volatility>volatilityLimit+1e-10)continue;
      const expectedReturn=riskFreeRate+exposure*(r-riskFreeRate);
      const utility=expectedReturn-0.5*A*volatility*volatility;
      if(utility>best.utility){best={utility,weights:risky.map(w=>w*exposure),cashWeight:1-exposure,estimatedVolatility:volatility,estimatedReturn:expectedReturn};}
    }
  }
  assert(Number.isFinite(best.utility),'無可行個人配置');
  assert(Math.abs(sum(best.weights)+best.cashWeight-1)<1e-7,'個人配置權重守恆失敗');
  return best;
}
function monthlyFunded({records,dates,monthlyReturns,budget,dcaMonths,riskFreeRate}){
  const results={};
  const lookup=new Map(dates.map((d,i)=>[d,i]));
  for(const mode of ['lump','dca']){
    let reserve=budget,account=0; const curves=[{date:records[0].estimateDate,total:budget,invested:0,reserve:budget}];
    const flows=[];const returns=[];
    for(let i=0;i<records.length;i++){
      const r=records[i];const idx=lookup.get(r.holdDate);
      assert(idx!==undefined,'回測日期沒有對應月報酬');
      const allocation=r.personal;
      const contribution=mode==='lump'?(i===0?budget:0):(i<dcaMonths?(i===dcaMonths-1?reserve:budget/dcaMonths):0);
      reserve-=contribution;account+=contribution;
      if(contribution>0)flows.push({date:r.estimateDate,amount:-contribution});
      const old=account+reserve;
      const riskyReturn=dot(allocation.weights,monthlyReturns[idx]);
      const holdingReturn=riskyReturn; // residual risk-free sleeve earns 0%; consistent with daily simulator
      account*=1+holdingReturn;
      const total=account+reserve;
      curves.push({date:r.holdDate,total,invested:account,reserve});
      returns.push(total/old-1);
    }
    const months=returns.length,finalWealth=curves.at(-1).total;
    let peak=budget,mdd=0,underwater=0,longest=0,streak=0;
    for(const p of curves.slice(1)){
      peak=Math.max(peak,p.total);mdd=Math.min(mdd,p.total/peak-1);
      if(p.total<peak-1e-7){underwater++;streak++;longest=Math.max(longest,streak);}else streak=0;
    }
    const annualArithmeticReturn=avg(returns)*12;
    const sd=months>1?Math.sqrt(sum(returns.map(r=>(r-annualArithmeticReturn/12)**2))/(months-1)*12):0;
    const threshold=Math.pow(1+riskFreeRate,1/12)-1;
    const downside=Math.sqrt(avg(returns.map(r=>Math.min(0,r-threshold)**2))*12);
    const cagr=finalWealth>0?Math.pow(finalWealth/budget,12/months)-1:null;
    const investedCapital=sum(flows.map(f=>-f.amount));
    const stats={finalWealth,profit:finalWealth-budget,cagr,monthlyMDD:mdd,annualArithmeticReturn,annualVolatility:sd,
      sharpe:sd>1e-12?(annualArithmeticReturn-riskFreeRate)/sd:null,
      sortino:downside>1e-12?(annualArithmeticReturn-riskFreeRate)/downside:null,
      calmar:mdd<0?cagr/Math.abs(mdd):null,underwaterMonths:underwater,longestUnderwaterMonths:longest,
      investedCapital,investedAccountXIRR:xirr([...flows,{date:curves.at(-1).date,amount:account}]),months};
    results[mode]={curves,stats};
  }
  return results;
}
function personalizedRolling({dates,monthlyReturns,records,windowMonths,riskFreeRate,maxWeight,personal,budget,dcaMonths}){
  assert(Array.isArray(records)&&records.length>0,'無逐月權重資料');
  assert(personal&&typeof personal==='object','缺少個人化設定');
  const {A,volatilityLimit=0.35,boundary=false}=personal;
  assert((boundary===true&&A===null)||(!boundary&&Number.isFinite(A)&&Math.abs(A)<1e6),'個人 A 無效');
  assert(Number.isFinite(volatilityLimit)&&volatilityLimit>0&&volatilityLimit<=2,'波動率上限無效');
  assert(Number.isFinite(budget)&&budget>0&&Number.isInteger(dcaMonths)&&dcaMonths>=1&&dcaMonths<=records.length,'資金及 DCA 期數無效');
  const nextRecords=records.map((r)=>{
    const idx=dates.indexOf(r.estimateDate);
    assert(idx>=windowMonths-1,'個人配置估計日資料不足');
    const history=monthlyReturns.slice(idx-windowMonths+1,idx+1);
    const {mu,cov}=estimateMoments(history);
    const chosen=pickPersonalWeights({mu,cov,riskFreeRate,A,maxWeight,volatilityLimit,boundary});
    return {...r,personal:chosen};
  });
  const strategies=monthlyFunded({records:nextRecords,dates,monthlyReturns,budget,dcaMonths,riskFreeRate});
  return {meta:{A,boundary,volatilityLimit,months:nextRecords.length,budget,dcaMonths,
    rfCashAssumption:'現金及無風險資產皆以 0% 現金報酬計價；風險係數最適化仍以所輸入的年化無風險利率作門檻（模型與實現之間存在假設差異）',
    approximate:true,noLookahead:true},records:nextRecords.map(r=>({estimateDate:r.estimateDate,holdDate:r.holdDate,...r.personal})),strategies};
}
function personalDaily({dailyPrices,records,budget,dcaMonths}){
  const map=new Map(dailyPrices.map(x=>[x.date,x]));
  const first=records[0].estimateDate,last=records.at(-1).holdDate;
  const rows=dailyPrices.filter(x=>x.date>=first&&x.date<=last);
  for(const r of records)assert(map.has(r.estimateDate)&&map.has(r.holdDate),'日行情缺少個人策略月末基準');
  const strategies={};
  for(const mode of ['lump','dca']){
    let reserve=budget,liquidCash=0,units=Array(rows[0].values.length).fill(0),i=0;
    const points=[];
    for(const row of rows){
      if(i<records.length&&row.date===records[i].estimateDate){
        const contribution=mode==='lump'?(i===0?budget:0):(i<dcaMonths?(i===dcaMonths-1?reserve:budget/dcaMonths):0);
        reserve-=contribution;
        const account=liquidCash+sum(units.map((u,j)=>u*row.values[j]))+contribution;
        const w=records[i].personal.weights;
        units=w.map((fraction,j)=>account*fraction/row.values[j]);
        liquidCash=account*(1-sum(w));i++;
      }
      const invested=liquidCash+sum(units.map((u,j)=>u*row.values[j]));
      points.push({date:row.date,total:reserve+invested,reserve,invested});
    }
    let peak=-Infinity,mdd=0,peakDate=null,troughDate=null,seenPeak=null;
    for(const p of points){if(p.total>peak){peak=p.total;seenPeak=p.date;}const dd=p.total/peak-1;if(dd<mdd){mdd=dd;peakDate=seenPeak;troughDate=p.date;}}
    strategies[mode]={dailyMDD:mdd,peakDate,troughDate,finalWealth:points.at(-1).total,points};
  }
  return {meta:{firstDate:first,lastDate:last,priceDays:rows.length},strategies};
}
module.exports={personalizedRolling,pickPersonalWeights,personalDaily};
