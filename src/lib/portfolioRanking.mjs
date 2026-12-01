// IRPA: ranking is descriptive, not an investment prediction.
export const DEFAULT_WEIGHTS = Object.freeze({ mdd:35, calmar:30, sharpe:20, cagr:15 });
const finite = n => typeof n === 'number' && Number.isFinite(n);
export function comparableKey(r) {
  return JSON.stringify([r?.currency,r?.mode,r?.startDate,r?.endDate,r?.months,r?.strategy,r?.windowMonths]);
}
export function qualifying(r, exploratory=false) {
  if (!r || !finite(r.monthlyMDD) || r.monthlyMDD > 0 || r.constraintsPass === false) return false;
  if (exploratory && r.status === 'unverified') return true;
  if (r.status !== 'pass') return false;
  if (!finite(r.lossLimitPct) || r.lossLimitPct <= 0) return false;
  if (Math.abs(r.monthlyMDD) > r.lossLimitPct / 100 + 1e-10) return false;
  if (r.constraintsPass === false) return false;
  return true;
}
export function bestByGroupInCohort(rows, key, exploratory=false) {
  const best = new Map();
  for (const r of rows) {
    if (!qualifying(r,exploratory) || comparableKey(r)!==key) continue;
    const group = r.group;
    if (!group) continue;
    const prev=best.get(group);
    if (!prev || r.monthlyMDD > prev.monthlyMDD || (r.monthlyMDD === prev.monthlyMDD && String(r.savedAt)>String(prev.savedAt))) best.set(group,r);
  }
  return [...best.values()];
}
export function cohortsOf(rows, exploratory=false) {
  const keys = [...new Set(rows.filter(r=>qualifying(r,exploratory)).map(comparableKey))];
  return keys.map(key=>({key,rows:bestByGroupInCohort(rows,key,exploratory)})).sort((a,b)=>b.rows.length-a.rows.length || a.key.localeCompare(b.key));
}
export function calmarOf(r) {
  // Monthly peak-to-trough MDD with annualized CAGR: approximation, labelled in UI.
  const cagr = finite(r.cagr) ? r.cagr : finite(r.annualReturn) ? r.annualReturn : null;
  if (cagr === null || !finite(r.monthlyMDD) || r.monthlyMDD >= 0) return null;
  return cagr / Math.abs(r.monthlyMDD);
}
export function metrics(r) {
  return {mdd:finite(r.monthlyMDD)?r.monthlyMDD:null,
    calmar:calmarOf(r),sharpe:finite(r.sharpe)?r.sharpe:null,
    cagr:finite(r.cagr)?r.cagr:finite(r.annualReturn)?r.annualReturn:null};
}
export function weightError(w) {
  if (!w || Object.keys(DEFAULT_WEIGHTS).some(k=>!finite(w[k])||w[k]<0||w[k]>100)) return '四項權重均須為 0–100 的數字';
  return Math.abs(Object.keys(DEFAULT_WEIGHTS).reduce((n,k)=>n+w[k],0)-100)>1e-7 ? '四項權重合計須等於 100%' : null;
}
export function rankCohort(rows,weights=DEFAULT_WEIGHTS) {
  const error=weightError(weights);
  if(error) return {error,ranked:[],eligible:[],excluded:[]};
  const eligible=[]; const excluded=[];
  // Do not silently reward missing measurements with a 0 score.
  for(const r of rows){ const m=metrics(r); const missing=Object.entries(weights).filter(([k,w])=>w>0&&!finite(m[k])).map(([k])=>k);
    if(missing.length) excluded.push({record:r,missing}); else eligible.push({record:r,metric:m}); }
  if(eligible.length<2) return {error:null,ranked:[],eligible,excluded,reason:'至少需要兩組具備所有啟用指標的組合，才能形成跨組排名'};
  const keys=Object.keys(DEFAULT_WEIGHTS).filter(k=>weights[k]>0);
  const ranked=eligible.map(p=>{
    const percentiles={};
    for(const key of keys){
      const values=eligible.map(x=>x.metric[key]);
      const less=values.filter(v=>v<p.metric[key]).length;
      const equals=values.filter(v=>v===p.metric[key]).length;
      // Midrank; tie handling is transparent and deterministic.
      percentiles[key]=100*(less+(equals-1)/2)/(eligible.length-1);
    }
    return {...p,percentiles,score:keys.reduce((s,k)=>s+weights[k]*percentiles[k]/100,0)};
  }).sort((a,b)=>b.score-a.score || b.record.monthlyMDD-a.record.monthlyMDD || String(a.record.group).localeCompare(String(b.record.group)));
  return {error:null,ranked,eligible,excluded,reason:null};
}
export function holdoutStatus(r) {
  // Never infer an independent holdout from the training/test period of the same selected Rolling records.
  if(!r?.holdout || !r.holdout.independent || !finite(r.holdout.monthlyMDD))return '尚未提供獨立保留期間驗證';
  return r.holdout.status === 'pass' ? '獨立保留期間：通過' : r.holdout.status === 'fail' ? '獨立保留期間：未通過' : '獨立保留期間：待審核';
}
