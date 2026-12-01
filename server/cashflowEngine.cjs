"use strict";
// IRPA funded-investment simulator. Input: existing walk-forward rolling results.
// Assumptions: trades and contributions at the START of each holding month;
// leftover DCA cash earns 0%; monthly rebalancing; zero fees and taxes.
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const dot = (a,b) => a.reduce((s,x,i) => s + x*b[i],0);
const avg = a => a.reduce((s,x)=>s+x,0)/a.length;
const days = (a,b) => (Date.parse(b)-Date.parse(a))/86400000;
function xnpv(rate, cashflows) {
  const base=cashflows[0].date;
  return cashflows.reduce((s,{date,amount}) => s + amount / Math.pow(1+rate,days(base,date)/365.25),0);
}
function xirr(cashflows) {
  if(cashflows.length<2 || !cashflows.some(x=>x.amount<0) || !cashflows.some(x=>x.amount>0)) return null;
  let lo=-0.9999, hi=1;
  let flo=xnpv(lo,cashflows), fhi=xnpv(hi,cashflows);
  while(Number.isFinite(fhi) && flo*fhi>0 && hi<1e6) {hi=2*hi+1; fhi=xnpv(hi,cashflows);}
  if(!Number.isFinite(flo)||!Number.isFinite(fhi)||flo*fhi>0) return null;
  for(let i=0;i<150;i++) {
    const mid=(lo+hi)/2, fm=xnpv(mid,cashflows);
    if(!Number.isFinite(fm)) return null;
    if(Math.abs(fm)<1e-8 || hi-lo<1e-12) return mid;
    if(flo*fm<=0) hi=mid; else {lo=mid;flo=fm;}
  }
  return (lo+hi)/2;
}
function summarize(curves, returns, budget, riskFreeRate, flows, investedFinal) {
  const months=returns.length;
  const totalFinal=curves.at(-1).total;
  const years=months/12;
  const cagr=years>0 && totalFinal>0 ? Math.pow(totalFinal/budget,1/years)-1 : null;
  const arithmeticAnnual=avg(returns)*12;
  const sd=months>1?Math.sqrt(returns.reduce((s,r)=>s+(r-arithmeticAnnual/12)**2,0)/(months-1)*12):0;
  const hurdle=Math.pow(1+riskFreeRate,1/12)-1;
  const sortinoDownside=Math.sqrt(avg(returns.map(r=>Math.min(0,r-hurdle)**2))*12);
  let peak=curves[0].total, mdd=0, underwaterMonths=0, longestUnderwater=0, streak=0;
  for(const c of curves.slice(1)) {
    peak=Math.max(peak,c.total);
    mdd=Math.min(mdd,c.total/peak-1);
    if(c.total<peak-1e-9) {underwaterMonths++;streak++;longestUnderwater=Math.max(longestUnderwater,streak);}
    else streak=0;
  }
  const allflows=[...flows,{date:curves.at(-1).date,amount:investedFinal}];
  return {finalWealth:totalFinal,profit:totalFinal-budget,cagr,
    monthlyMDD:mdd,annualArithmeticReturn:arithmeticAnnual,annualVolatility:sd,
    sharpe:sd>1e-12?(arithmeticAnnual-riskFreeRate)/sd:null,
    sortino:sortinoDownside>1e-12?(arithmeticAnnual-riskFreeRate)/sortinoDownside:null,
    calmar:mdd<0 && cagr!==null?cagr/Math.abs(mdd):null,
    underwaterMonths,longestUnderwaterMonths:longestUnderwater,
    investedCapital:flows.reduce((s,x)=>s-x.amount,0),
    investedAccountXIRR:xirr(allflows),
    months};
}
function simulateCashflows({dates, monthlyReturns, records, budget=1000000, dcaMonths=12, riskFreeRate=0.03}) {
  assert(Array.isArray(dates)&&Array.isArray(monthlyReturns)&&dates.length===monthlyReturns.length,'資料日期與月報酬不符');
  assert(Array.isArray(records)&&records.length>0,'缺少 Rolling 回測逐月權重');
  assert(Number.isFinite(budget)&&budget>0,'初始預算必須大於 0');
  assert(Number.isInteger(dcaMonths)&&dcaMonths>=1&&dcaMonths<=records.length,`DCA 月數必須介於 1～${records.length}`);
  assert(Number.isFinite(riskFreeRate) && riskFreeRate>-1,'無風險利率無效');
  const startAt=dates.indexOf(records[0].holdDate);
  assert(startAt>0,'缺少第一次持有月份或前一個月末日期');
  const methods=['gmv','tangency','equal'];
  const output={};
  for(const method of methods) {
    const tracks={};
    for(const mode of ['lump','dca']) {
      let invested=0, cash=budget;
      const curves=[{date:dates[startAt-1],invested:0,cash:budget,total:budget}];
      const returns=[], flows=[];
      for(let i=0;i<records.length;i++) {
        const record=records[i], idx=startAt+i;
        assert(dates[idx]===record.holdDate,'Rolling records 與市場日期未對齊');
        const r=monthlyReturns[idx], w=record.weights?.[method];
        assert(Array.isArray(w)&&w.length===r.length&&w.every(Number.isFinite),'策略權重缺漏');
        assert(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-6 && w.every(x=>x>=-1e-8),'權重總和或限制不正確');
        const contribution=mode==='lump'?(i===0?budget:0):(i<dcaMonths?(i===dcaMonths-1?cash:budget/dcaMonths):0);
        cash-=contribution;
        invested+=contribution;
        if(contribution>0) flows.push({date:curves.at(-1).date,amount:-contribution});
        const grossReturn=dot(w,r);
        assert(grossReturn>-1 && Number.isFinite(grossReturn),'策略月報酬異常');
        const oldTotal=curves.at(-1).total;
        invested*=1+grossReturn;
        const total=invested+cash;
        returns.push(total/oldTotal-1);
        curves.push({date:record.holdDate,invested,cash,total});
      }
      tracks[mode]={curves,stats:summarize(curves,returns,budget,riskFreeRate,flows,invested)};
    }
    output[method]=tracks;
  }
  return {meta:{budget,dcaMonths,backtestMonths:records.length,baseDate:dates[startAt-1],
    assumptions:['相同初始資金預算，DCA 未投入現金計入總財富','DCA 預算於前幾個月等額投入','月初（以前月末資料為基準）投入並按上期估計權重再平衡','未投入現金報酬率為 0%','不計稅費與交易成本','最大回撤僅月頻','XIRR 僅針對已投入資金的外部現金流，與總預算 CAGR 定義不同']},strategies:output};
}
module.exports={simulateCashflows,xirr};
