// IRPA portfolio experiment history: pure functions; no market data is recalculated here.
export const STORE_KEY = 'irpa.portfolioMemory.v1';
const number = x => typeof x === 'number' && Number.isFinite(x);
const normSymbol = s => String(s || '').trim().toUpperCase();
export const symbolsOf = s => [...new Set((Array.isArray(s) ? s : String(s || '').split(/[,，;；\s]+/)).map(normSymbol).filter(Boolean))];
export const groupId = symbols => symbolsOf(symbols).sort().join('|');
export const pct = value => number(value) ? (value * 100).toFixed(2) + '%' : '—';

export function makeSnapshot(backtest, settings, personalResult, suitability) {
  const p = backtest?.data?.personal;
  const stats = p?.strategies?.lump?.stats;
  const records = p?.records;
  if (!stats || !Array.isArray(records) || !records.length || !number(stats.monthlyMDD)) return null;
  const names = symbolsOf(settings?.symbols || personalResult?.market?.assetNames || backtest?.market?.assets?.map(x => x.symbol));
  if (!names.length) return null;
  const first = records[0], last = records[records.length - 1];
  const months = records.length;
  const tolerance = suitability?.lossTolerancePct === '' || suitability?.lossTolerancePct == null ? null : Number(suitability.lossTolerancePct);
  const lossLimit = Number.isFinite(tolerance) && tolerance > 0 && tolerance <= 100 ? tolerance : null;
  const mdd = stats.monthlyMDD; // negative drawdown: -0.12 is better than -0.25.
  const maxPct = Number(settings?.maxWeightPct);
  // Personal Rolling typically changes weights monthly. Static optimization weights are context, NOT the backtested weights.
  const staticWeights = personalResult?.optimal?.weights;
  const namedWeights = Array.isArray(staticWeights) && staticWeights.length === names.length
    ? names.map((symbol, i) => ({symbol, weight: staticWeights[i]})) : [];
  const record = {
    id: '', savedAt: '', label: names.join(' + '), symbols: names, group: groupId(names),
    strategy: 'personal-cara-rolling', mode: 'lump',
    startDate: first?.holdDate || null, endDate: last?.holdDate || null,
    months, currency: settings?.baseCurrency || 'TWD',
    windowMonths: Number(settings?.windowMonths || p?.meta?.windowMonths || 12),
    maxWeightPct: Number.isFinite(maxPct) ? maxPct : null,
    lossLimitPct: lossLimit,
    monthlyMDD: mdd, cagr: number(stats.cagr) ? stats.cagr : null, annualReturn: number(stats.cagr) ? stats.cagr : null,
    sharpe: number(stats.sharpe) ? stats.sharpe : null, annualVolatility: number(stats.annualVolatility) ? stats.annualVolatility : null,
    finalWealth: number(stats.finalWealth) ? stats.finalWealth : null,
    dailyMDD: number(p?.daily?.strategies?.lump?.dailyMDD) ? p.daily.strategies.lump.dailyMDD : null,
    referenceWeights: namedWeights,
    constraintsPass: null, // Only explicit validation may set this false/true.
    holdout: null, // Holdout must be independently run; never invented from selected data.
    weightDescription: '參考：第三頁靜態最適權重；本筆績效來自逐月重新最佳化之 Rolling 回測',
    status: lossLimit === null ? 'unverified' : Math.abs(mdd) <= lossLimit / 100 + 1e-10 ? 'pass' : 'fail',
  };
  // Fingerprint distinguishes the same securities tested again with other inputs/results.
  record.fingerprint = JSON.stringify([record.group, record.strategy, record.mode, record.startDate, record.endDate, record.months, record.currency, record.windowMonths, record.maxWeightPct, record.lossLimitPct, record.monthlyMDD, record.annualReturn, record.sharpe, record.annualVolatility, backtest?.requestedPersonalCE]);
  return record;
}
export function addSnapshot(existing, snapshot, at = new Date().toISOString()) {
  if (!snapshot) return existing;
  if (existing.some(x => x.fingerprint === snapshot.fingerprint)) return existing;
  const id = `pm-${at.replace(/\D/g, '')}-${Math.random().toString(36).slice(2, 8)}`;
  return [...existing, {...snapshot, id, savedAt: at}];
}
export const comparableKey = x => JSON.stringify([x.currency, x.mode, x.startDate, x.endDate, x.months, x.strategy, x.windowMonths]);
export function bestPerGroup(records, options = {}) {
  const { requireComparableTo = null } = options;
  const pool = (records || []).filter(x => x && Number.isFinite(x.monthlyMDD) && x.status === 'pass' && (!requireComparableTo || comparableKey(x) === requireComparableTo));
  const groups = new Map();
  for (const r of pool) {
    const previous = groups.get(r.group);
    if (!previous || r.monthlyMDD > previous.monthlyMDD || (r.monthlyMDD === previous.monthlyMDD && String(r.savedAt) > String(previous.savedAt))) groups.set(r.group, r);
  }
  return [...groups.values()].sort((a,b) => b.monthlyMDD - a.monthlyMDD || a.label.localeCompare(b.label));
}
export function validateImport(input) {
  if (!Array.isArray(input) || input.length > 20000) throw Error('匯入檔必須是最多 20,000 筆的紀錄陣列。');
  return input.filter(x => x && typeof x.id === 'string' && Array.isArray(x.symbols) && x.symbols.length && typeof x.group === 'string' && number(x.monthlyMDD) && ['pass','fail','unverified'].includes(x.status)).map(x => ({
    ...x, symbols: symbolsOf(x.symbols).slice(0,100), label: String(x.label || '').slice(0,180),
  }));
}

// Called synchronously at the successful backtest callback, NOT by a report-tab effect.
export const STORE_EVENT = 'irpa:portfolio-memory-updated';
export function recordPortfolioBacktest(backtest, settings, personalResult, suitability) {
  const snap = makeSnapshot(backtest, settings, personalResult, suitability);
  if (!snap) {
    const p = backtest?.data?.personal;
    return { saved:false, reason: !p ? '此回測沒有個人化 Rolling 結果（目前僅支援 CARA Rolling 單筆投入）。' :
      !p.strategies?.lump?.stats ? '回測缺少 personal.strategies.lump.stats。' :
      !Array.isArray(p.records) || !p.records.length ? '回測缺少個人化逐月紀錄。' :
      !Number.isFinite(p.strategies.lump.stats.monthlyMDD) ? '缺少數值型 monthlyMDD，請確認回測 API 回傳格式。' :
      '無法辨識股票／ETF 標的。'};
  }
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const current = validateImport(JSON.parse(raw || '[]'));
    const next = addSnapshot(current, snap);
    const duplicated = next.length === current.length;
    if (!duplicated) localStorage.setItem(STORE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(STORE_EVENT, {detail:{count:next.length, duplicated}}));
    return {saved:true, duplicated, count:next.length};
  } catch(error) {
    return {saved:false, reason:'瀏覽器儲存失敗：'+String(error?.message||error)};
  }
}
