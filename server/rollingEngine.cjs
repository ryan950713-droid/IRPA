"use strict";

// IRPA Rolling Window engine (monthly simple returns, decimals).
// No market-data fetching. Inputs MUST already be aligned, complete and in one base currency.
// Backtests use the weights estimated at month t for realized returns of month t+1.

function assert(condition, message) { if (!condition) throw new Error(message); }
function sum(a) { return a.reduce((s, x) => s + x, 0); }
function dot(a, b) { return a.reduce((s, x, i) => s + x * b[i], 0); }
function norm(a) { return Math.sqrt(dot(a, a)); }
function matVec(a, x) { return a.map(row => dot(row, x)); }
function quad(a, x) { return dot(x, matVec(a, x)); }
function mean(a) { return sum(a) / a.length; }

function moments(rows) {
  const t = rows.length, n = rows[0].length;
  assert(t >= 3, "滾動視窗至少需要 3 個月報酬");
  const mu = Array.from({length:n}, (_,j) => mean(rows.map(r => r[j])) * 12);
  const cov = Array.from({length:n}, (_,i) => Array.from({length:n}, (_,j) => {
    const mi = mu[i] / 12, mj = mu[j] / 12;
    return rows.reduce((s,r) => s + (r[i]-mi)*(r[j]-mj),0) / (t-1) * 12;
  }));
  return {mu, cov};
}

// Euclidean projection to capped simplex {w >= 0, sum(w)=1, w <= cap}.
function projectCapped(v, cap = 1) {
  const n = v.length;
  assert(n > 0 && Number.isFinite(cap) && cap > 0 && cap <= 1 && n * cap >= 1 - 1e-10,
    `單檔上限不可行：${n} 檔資產，每檔上限 ${(cap * 100).toFixed(2)}%`);
  if (n * cap <= 1 + 1e-12) return Array(n).fill(1 / n);
  let lo = Math.min(...v) - cap - 1, hi = Math.max(...v) + 1;
  for(let k=0;k<100;k++) {
    const mid = (lo + hi) / 2;
    const mass = sum(v.map(x => Math.min(cap, Math.max(0, x-mid))));
    if (mass > 1) lo = mid; else hi = mid;
  }
  return v.map(x => Math.min(cap, Math.max(0, x-(lo+hi)/2)));
}

// Convex FISTA: min 0.5*w'cov*w - linear'w over capped simplex.
function fistaQuadratic(cov, linear, cap, start, maxIter=8000) {
  const n = cov.length;
  // Safe upper bound for Hessian spectral norm for a covariance matrix (PSD).
  const L = Math.max(1e-8, Math.max(...cov.map(row => sum(row.map(Math.abs)))));
  let x = projectCapped(start || Array(n).fill(1/n),cap);
  let y = x.slice(), t = 1;
  const objective = w => 0.5*quad(cov,w) - dot(linear,w);
  for(let k=0;k<maxIter;k++) {
    const cy = matVec(cov,y);
    const next = projectCapped(y.map((v,i) => v-(cy[i]-linear[i])/L),cap);
    if (Math.max(...next.map((v,i)=>Math.abs(v-x[i]))) < 1e-10) return next;
    const tNext=(1+Math.sqrt(1+4*t*t))/2;
    const extrapolated=next.map((v,i)=>v+(t-1)/tNext*(v-x[i]));
    // Adaptive restart on objective increase to stabilize convergence.
    if(objective(extrapolated) > objective(next)) { y=next.slice(); t=1; }
    else { y=extrapolated; t=tNext; }
    x=next;
  }
  return x;
}

function optimizeWindow(rows, riskFreeRate, maxWeight=1) {
  const {mu,cov} = moments(rows);
  const n=mu.length;
  // Tiny regularization for near-identical assets.
  const S=cov.map((row,i)=>row.map((v,j)=>v+(i===j?1e-9:0)));
  const eq=Array(n).fill(1/n);
  const zero=Array(n).fill(0);
  const gmv=fistaQuadratic(S,zero,maxWeight,eq);
  const excess=mu.map(x=>x-riskFreeRate);
  // If every asset fails to beat rf, a positive-Sharpe tangency does not exist.
  let tangency=null;
  if(Math.max(...excess)>0) {
    // Search convex risk / linear-return tradeoff; with caps this is a
    // numerical approximation, not a closed-form exact max-Sharpe solution.
    const scale=Math.max(...S.map((r)=>sum(r.map(Math.abs))),1e-6);
    const erScale=Math.max(...excess.map(Math.abs),1e-6);
    const candidates=[gmv];
    for(let k=0;k<48;k++) {
      const lam=(scale/erScale)*Math.exp(-8+16*k/47);
      const linear=excess.map(x=>x*lam);
      candidates.push(fistaQuadratic(S,linear,maxWeight,eq,3500));
    }
    let best=-Infinity;
    for (const w of candidates) {
      const risk=Math.sqrt(Math.max(quad(cov,w),0));
      const sharpe=risk>1e-12 ? dot(excess,w)/risk : -Infinity;
      if(sharpe>best) {best=sharpe;tangency=w;}
    }
  }
  return {gmv,tangency,mu,cov};
}

function validate({symbols, dates, monthlyReturns, windowMonths, riskFreeRate, maxWeight}) {
  assert(Array.isArray(symbols) && symbols.length>=2, "至少需要兩檔資產");
  assert(new Set(symbols).size===symbols.length, "股票代號不可重複");
  assert(Array.isArray(dates) && Array.isArray(monthlyReturns) && dates.length===monthlyReturns.length,
    "dates 與 monthlyReturns 長度必須一致");
  assert(Number.isInteger(windowMonths) && windowMonths>=3, "windowMonths 必須是至少 3 的整數");
  assert(dates.length>windowMonths, "共同月報酬樣本必須大於滾動視窗");
  assert(Number.isFinite(riskFreeRate), "無風險利率必須是小數，例如 0.03");
  projectCapped(Array(symbols.length).fill(0),maxWeight);
  for(let i=0;i<dates.length;i++) {
    assert(/^\d{4}-\d{2}-\d{2}$/.test(dates[i]) && (i===0 || dates[i]>dates[i-1]), "日期必須唯一、遞增且為 YYYY-MM-DD");
    const r=monthlyReturns[i];
    assert(Array.isArray(r) && r.length===symbols.length && r.every(v=>Number.isFinite(v) && v>-1),
      `第 ${i+1} 個月的報酬不完整或無效`);
  }
}

/**
 * @param {object} input
 * symbols: string[]; dates: YYYY-MM-DD[] monthly return-end dates;
 * monthlyReturns: number[][] (simple monthly returns, decimals, rows=time);
 * windowMonths: integer >=3; riskFreeRate: annual decimal; maxWeight: decimal.
 * This expects adjusted-close, FX-converted, aligned monthly returns from upstream.
 */
function calculateRollingPortfolio(input) {
  const {symbols,dates,monthlyReturns,windowMonths=36,riskFreeRate=0.03,maxWeight=1}=input||{};
  validate({symbols,dates,monthlyReturns,windowMonths,riskFreeRate,maxWeight});
  const records=[], curves=[];
  const methods=["gmv","tangency","equal"];
  const nav={gmv:1,tangency:1,equal:1};
  const streams={gmv:[],tangency:[],equal:[]};
  const eq=Array(symbols.length).fill(1/symbols.length);
  const startIndex=windowMonths-1;
  curves.push({date:dates[startIndex],...nav});
  for(let estimateIdx=startIndex;estimateIdx<monthlyReturns.length-1;estimateIdx++) {
    const history=monthlyReturns.slice(estimateIdx-windowMonths+1,estimateIdx+1);
    const opt=optimizeWindow(history,riskFreeRate,maxWeight);
    const targetIdx=estimateIdx+1;
    const realized=monthlyReturns[targetIdx];
    const tWeights=opt.tangency || opt.gmv;
    const weights={gmv:opt.gmv,tangency:tWeights,equal:eq};
    records.push({
      estimateDate:dates[estimateIdx],holdDate:dates[targetIdx],
      weights, tangentFallback:!opt.tangency,
      // All estimates use only the training window ending at estimateDate.
      trainingStart:dates[estimateIdx-windowMonths+1],trainingEnd:dates[estimateIdx]
    });
    for (const m of methods) {
      const r=dot(weights[m],realized);
      streams[m].push(r);
      nav[m]*=1+r;
    }
    curves.push({date:dates[targetIdx],...nav});
  }
  const stats=Object.fromEntries(methods.map(m=>{
    const returns=streams[m];
    const ann=mean(returns)*12;
    const sd=Math.sqrt(returns.reduce((s,r)=>s+(r-ann/12)**2,0)/Math.max(returns.length-1,1)*12);
    let peak=1,mdd=0,wealth=1;
    for(const r of returns) { wealth*=1+r;peak=Math.max(peak,wealth);mdd=Math.min(mdd,wealth/peak-1); }
    return [m,{annualArithmeticReturn:ann,annualVolatility:sd,sharpe:sd>0?(ann-riskFreeRate)/sd:null,
      monthlyMDD:mdd,finalNAV:wealth,months:returns.length}];
  }));
  return {success:true,meta:{symbols,windowMonths,riskFreeRate,maxWeight,
    observations:monthlyReturns.length,backtestMonths:records.length,
    assumptions:["每月末估計下一個月的權重","每月再平衡","未計交易成本","月頻MDD（非日頻）",
      "受上限限制的最大Sharpe為數值近似"]},records,curves,stats};
}
module.exports={calculateRollingPortfolio,projectCapped,optimizeWindow};
