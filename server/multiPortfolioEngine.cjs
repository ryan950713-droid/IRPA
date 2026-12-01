"use strict";
// IRPA: annualized historical inputs, long-only and fully invested.
// Projected gradient (FISTA with monotone restart), bounded simplex 0 <= w_i <= cap.
function calculateMultiPortfolio(input) {
  const assets = input?.assets, covariance = input?.covariance;
  const rf = Number(input?.riskFreeRate);
  const n = assets?.length || 0;
  const cap = input?.maxWeight == null ? 1 : Number(input.maxWeight);
  if (!Array.isArray(assets) || n < 2 || n > 30) throw Error('資產必須為 2～30 檔');
  if (!Number.isFinite(rf) || rf < -0.1 || rf > 0.3) throw Error('無風險利率須介於 -10%～30%');
  if (!Number.isFinite(cap) || cap <= 0 || cap > 1 || n * cap < 1 - 1e-10)
    throw Error(`持股上限不可行：${n} 檔股票，單檔至少要允許 ${(100/n).toFixed(2)}%`);
  if (assets.some(a => !a || !a.name || !Number.isFinite(a.expectedReturn) || !(a.volatility > 0)))
    throw Error('資產歷史報酬或年化波動率無效');
  if (!Array.isArray(covariance) || covariance.length !== n || covariance.some(r => !Array.isArray(r) || r.length !== n || r.some(x => !Number.isFinite(x))))
    throw Error('共變異數矩陣格式無效');
  for(let i=0;i<n;i++) {
    if(!(covariance[i][i]>0)) throw Error('共變異數對角線必須大於零');
    for(let j=i+1;j<n;j++) if(Math.abs(covariance[i][j]-covariance[j][i])>1e-7) throw Error('共變異數矩陣不對稱');
  }
  const mu = assets.map(a=>a.expectedReturn);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const matVec=x=>covariance.map(row=>dot(row,x));
  const variance=x=>dot(x,matVec(x));
  function project(v) {
    // KKT: w_i = clamp(v_i - theta, 0, cap), and sum_i w_i = 1.
    let lo=Math.min(...v)-cap, hi=Math.max(...v);
    for(let k=0;k<90;k++) {
      const mid=(lo+hi)/2;
      const sum=v.reduce((s,x)=>s+Math.max(0,Math.min(cap,x-mid)),0);
      if(sum>1) lo=mid; else hi=mid;
    }
    const theta=(lo+hi)/2;
    const w=v.map(x=>Math.max(0,Math.min(cap,x-theta)));
    // Floating point clean-up without breaching the box constraints.
    let rem=1-w.reduce((s,x)=>s+x,0);
    for(let i=0;i<n && Math.abs(rem)>1e-13;i++) {
      const d=rem>0 ? Math.min(rem,cap-w[i]) : -Math.min(-rem,w[i]);
      w[i]+=d; rem-=d;
    }
    return w;
  }
  function evaluate(w) {
    const expectedReturn=dot(mu,w), risk=Math.sqrt(Math.max(0,variance(w)));
    return {weights:w.slice(),expectedReturn,risk,sharpe:risk>0?(expectedReturn-rf)/risk:null};
  }
  const L=Math.max(1e-12,...covariance.map(row=>row.reduce((s,x)=>s+Math.abs(x),0)));
  function optimize(lambda,starting) {
    let w=project(starting||Array(n).fill(1/n)), y=w.slice(),t=1;
    let last=Infinity;
    for(let k=0;k<5000;k++) {
      const grad=matVec(y).map((x,i)=>x-lambda*mu[i]);
      const next=project(y.map((x,i)=>x-grad[i]/L));
      const obj=.5*variance(next)-lambda*dot(mu,next);
      // Objective restart guards against accelerated oscillation.
      if(obj>last+1e-12) { y=w.slice();t=1;last=Infinity;continue; }
      const delta=Math.max(...next.map((x,i)=>Math.abs(x-w[i])));
      const newT=(1+Math.sqrt(1+4*t*t))/2;
      y=next.map((x,i)=>x+(t-1)/newT*(x-w[i]));
      w=next;t=newT;last=obj;
      if(delta<1e-11) break;
    }
    return evaluate(w);
  }
  const gmv=optimize(0);
  // Maximum-return endpoint given box constraints (greedy linear-program solution).
  const order=Array.from({length:n},(_,i)=>i).sort((i,j)=>mu[j]-mu[i]);
  const endpoint=Array(n).fill(0);
  let remaining=1;
  for(const i of order) {const x=Math.min(cap,remaining);endpoint[i]=x;remaining-=x;if(remaining<=1e-12)break;}
  const highest=evaluate(project(endpoint));
  const muSpan=Math.max(...mu)-Math.min(...mu);
  const lambdaMax=Math.max(1,25*L/Math.max(muSpan,1e-5));
  // 90 *sampled* solutions. Points may coincide if an active bound is reached.
  const frontier=[];
  let prev=gmv.weights;
  for(let k=0;k<90;k++) {
    let p;
    if(k===0)p=gmv;
    else if(k===89)p=highest;
    else {
      const t=k/89;
      p=optimize(lambdaMax*t*t,prev);
    }
    prev=p.weights;
    frontier.push(p);
  }
  // Highest Sharpe from sampled frontier: approximate, not guaranteed globally exact.
  const candidates=frontier.filter(p=>p.expectedReturn>rf && Number.isFinite(p.sharpe));
  const tangency=candidates.length?candidates.reduce((a,b)=>b.sharpe>a.sharpe?b:a):null;
  const cal=tangency?Array.from({length:141},(_,i)=>({risk:i/100*tangency.risk,expectedReturn:rf+i/100*(tangency.expectedReturn-rf)})):[];
  return {
    assets,covariance,riskFreeRate:rf,maxWeight:cap,gmv,tangency,frontier,cal,
    portfoliosEvaluated:frontier.length,method:'bounded-simplex-projected-gradient',
    approximate:true,constraints:`0 <= weight <= ${cap}; weights sum to 1`,
    dataType:'historical-annualized-inputs'
  };
}
module.exports={calculateMultiPortfolio};
