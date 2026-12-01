// IRPA 個人效用：CARA 樂透確定等值校準 + 有限曝險之均值/變異數近似。
// 數值單位：賭局/CE/參考財富皆為萬元；市場報酬及共變異數皆為年化小數。
export function gambleCE(a, low=0, high=200) {
  if (!Number.isFinite(a)) throw Error('風險係數無效');
  if (Math.abs(a)<1e-10) return (low+high)/2;
  const x=-a*low, y=-a*high, m=Math.max(x,y);
  const logMean=m+Math.log((Math.exp(x-m)+Math.exp(y-m))/2);
  return -logMean/a;
}
export function fitCARA(ce, low=0, high=200) {
  if (!(Number.isFinite(ce)&&low<high&&ce>low&&ce<high)) throw Error('CE 必須嚴格位於兩個賭局結果之間');
  const ev=(low+high)/2;
  if(Math.abs(ce-ev)<1e-9) return 0;
  // CE 隨 a 增大而遞減；bracket 在 [-64,64] (1/萬元)。
  let lo=-64, hi=64;
  for(let i=0;i<150;i++) {
    const mid=(lo+hi)/2;
    if(gambleCE(mid,low,high)>ce) lo=mid; else hi=mid;
  }
  return (lo+hi)/2;
}
const finite=(n)=>Number.isFinite(n);
const sum=a=>a.reduce((s,x)=>s+x,0);
const dot=(a,b)=>sum(a.map((x,i)=>x*b[i]));
export function evaluate(weights, mu, cov) {
  const r=dot(weights,mu);
  const v=weights.reduce((s,x,i)=>s+x*dot(cov[i],weights),0);
  return {annualReturn:r,variance:Math.max(0,v),volatility:Math.sqrt(Math.max(0,v))};
}
function projectCap(v, cap) {
  const n=v.length;
  if(n*cap<1-1e-9) throw Error(`單檔上限不可行：${n} 檔股票無法配置滿 100%`);
  if(n*cap<=1+1e-11) return Array(n).fill(1/n);
  let lo=Math.min(...v)-cap-1,hi=Math.max(...v)+1;
  for(let k=0;k<85;k++){
    const mid=(lo+hi)/2, mass=sum(v.map(x=>Math.max(0,Math.min(cap,x-mid))));
    if(mass>1)lo=mid;else hi=mid;
  }
  return v.map(x=>Math.max(0,Math.min(cap,x-(lo+hi)/2)));
}
export function optimizeTradeoff(mu,cov,lambda,cap=1,start=null) {
  const n=mu.length;
  const L=Math.max(1e-8,...cov.map(row=>sum(row.map(Math.abs))));
  let w=projectCap(start||Array(n).fill(1/n),cap),y=w.slice(),t=1;
  for(let k=0;k<3500;k++){
    const grad=cov.map((row,i)=>dot(row,y)-lambda*mu[i]);
    const next=projectCap(y.map((x,i)=>x-grad[i]/L),cap);
    const error=Math.max(...next.map((x,i)=>Math.abs(x-w[i])));
    const t2=(1+Math.sqrt(1+4*t*t))/2;
    y=next.map((x,i)=>x+(t-1)/t2*(x-w[i]));
    w=next;t=t2;
    if(error<1e-10)break;
  }
  return w;
}
export function personalizedPortfolio({assets,covariance,riskFreeRate=0.03,ce,referenceWealth=200,maxWeight=1,volatilityLimit=0.5,exposureStep=0.01}) {
  if(!Array.isArray(assets)||assets.length<2||assets.length>30) throw Error('需要 2～30 檔真實市場資產');
  const n=assets.length,mu=assets.map(a=>a.expectedReturn);
  if(mu.some(x=>!finite(x)))throw Error('歷史年化報酬資料缺失；禁止使用虛構資料');
  if(!Array.isArray(covariance)||covariance.length!==n||covariance.some(r=>!Array.isArray(r)||r.length!==n||r.some(x=>!finite(x))))throw Error('年化共變異數矩陣無效');
  if(!finite(referenceWealth)||referenceWealth<=0)throw Error('參考財富必須大於 0 萬元');
  if(!finite(maxWeight)||maxWeight<=0||maxWeight>1||n*maxWeight<1-1e-9)throw Error('單檔權重上限不可行');
  if(!finite(volatilityLimit)||volatilityLimit<=0||volatilityLimit>2)throw Error('波動率上限必須在 0～200% 內');
  if(!finite(riskFreeRate))throw Error('無風險報酬率無效');
  // CE=0 is the lower outcome of the 0/200 gamble. Its CARA
  // absolute risk aversion is +infinity, not a large finite coefficient.
  // Represent this limiting case explicitly instead of forcing a root solver.
  if (!finite(ce) || ce < 0 || ce >= 200) {
    throw Error('CE 必須介於 0～200 萬元；200 萬元是風險愛好無限極限，尚不提供有限 A 的配置求解');
  }
  const lowerBoundary = ce === 0;
  const a = lowerBoundary ? null : fitCARA(ce);
  const A = lowerBoundary ? null : a * referenceWealth;
  const gmv=optimizeTradeoff(mu,covariance,0,maxWeight);
  const spectral=Math.max(...covariance.map(r=>sum(r.map(Math.abs))));
  const spread=Math.max(...mu)-Math.min(...mu);
  const lamMax=Math.max(0.1,Math.min(50,20*spectral/Math.max(spread,1e-4)));
  const candidates=[gmv];let prev=gmv;
  for(let k=1;k<=89;k++) {
    const f=k/89;
    prev=optimizeTradeoff(mu,covariance,lamMax*f*f,maxWeight,prev);
    candidates.push(prev);
  }
  // Explicit capped high-return corner; ties split by optimizer automatically.
  candidates.push(optimizeTradeoff(mu,covariance,lamMax*10,maxWeight,prev));
  let best = lowerBoundary ? {
    weights: Array(n).fill(0),
    riskAssetWeights: Array(n).fill(0),
    cashWeight: 1,
    exposure: 0,
    annualReturn: riskFreeRate,
    volatility: 0,
    variance: 0,
    utility: null
  } : {utility:-Infinity};
  const plot=[], valid=[];
  for(const weights of candidates){
    const risky=evaluate(weights,mu,covariance);
    const candidate={weights:[...weights],...risky};
    if(!plot.some(p=>Math.abs(p.volatility-candidate.volatility)<1e-7&&Math.abs(p.annualReturn-candidate.annualReturn)<1e-7))plot.push(candidate);
    if (lowerBoundary) continue; // limit A -> +infinity selects risk-free when available
    for(let i=0;i<=Math.round(1/exposureStep);i++){
      const exposure=Math.min(1,i*exposureStep);
      const risk=exposure*risky.volatility;
      if(risk>volatilityLimit+1e-10)continue;
      const annualReturn=riskFreeRate+exposure*(risky.annualReturn-riskFreeRate);
      const variance=exposure*exposure*risky.variance;
      const utility=annualReturn-0.5*A*variance;
      const item={weights:weights.map(x=>x*exposure),riskAssetWeights:[...weights],cashWeight:1-exposure,exposure,annualReturn,volatility:risk,variance,utility};
      valid.push(item);
      if(utility>best.utility)best=item;
    }
  }
  if(!lowerBoundary && !finite(best.utility))throw Error('風險上限內找不到可行組合');
  return {calibration:{ce,expectedValue:100,riskPremium:100-ce,absoluteRiskAversion:a,localRelativeA:A,referenceWealth,interpretation:lowerBoundary?'此賭局下的極端風險趨避（CARA 正無限極限）':A<0?'此賭局下風險愛好':A>0?'此賭局下風險趨避':'此賭局下風險中立',boundaryCase:lowerBoundary?'CE_AT_LOWER_OUTCOME':null},optimal:best,frontier:plot.sort((a,b)=>a.volatility-b.volatility),constraints:{maxWeight,volatilityLimit,longOnly:true,cashAllowed:true,borrowingAllowed:false},market:{assetNames:assets.map(a=>a.name),riskFreeRate,annualReturns:mu},meta:{calibration:'CARA(50% 0萬元 / 50% 200萬元)',objective:'U=E(R)-0.5*A*variance',approximate:true,frontierPoints:plot.length,searchCandidates:valid.length,warning:lowerBoundary?'CE 為 0 萬元，位於賭局報酬下界；CARA 係數僅在正無限極限成立，因此 A 不顯示有限數值。當允許無風險資產時，極限解為 100% 現金／無風險資產。這只是模型邊界情境，不表示使用者必須如此投資。':'此 A 是以特定二元賭局、CARA 假設及參考財富作局部換算的情境值，不是已經驗證的個人真實風險係數。風險偏好與真實承受能力需分別評估；年化歷史均值不等於未來預測。'}};
}
