/** IRPA common manual-allocation policy. Percent units (0..100). */
export function uniqueSymbols(raw) {
  const tokens = Array.isArray(raw) ? raw : String(raw ?? '').toUpperCase().split(/[,，\s]+/);
  return [...new Set(tokens.map(s => String(s).trim().toUpperCase()).filter(Boolean))];
}
export function resolveManualWeights(symbols, overrides = {}) {
  const names = uniqueSymbols(symbols);
  if (!names.length) return { symbols: [], weights: {}, valid: false, source: 'empty', error: '請先輸入投資標的' };
  const explicit = names.filter(s => overrides?.[s] !== undefined && overrides?.[s] !== null && String(overrides[s]).trim() !== '');
  const weights = {};
  for (const s of explicit) {
    const v = Number(overrides[s]);
    if (!Number.isFinite(v) || v < 0 || v > 100) return { symbols: names, weights: {}, valid: false, source: 'invalid', error: `${s} 權重必須介於 0～100%` };
    weights[s] = v;
  }
  const assigned = explicit.reduce((t, s) => t + weights[s], 0);
  if (assigned > 100 + 1e-7) return { symbols: names, weights, valid: false, source: 'invalid', error: '指定權重合計超過 100%' };
  const missing = names.filter(s => !explicit.includes(s));
  if (missing.length === 0 && Math.abs(100 - assigned) > 1e-6) return { symbols: names, weights, valid: false, source: 'invalid', error: '全部權重均已指定，但合計不等於 100%' };
  if (missing.length) {
    const remaining = Math.max(0, 100 - assigned);
    // Retain exact precision; rounding belongs to presentation only.
    missing.forEach(s => { weights[s] = remaining / missing.length; });
  }
  return { symbols: names, weights, valid: true, total: names.reduce((t,s)=>t+weights[s],0), source: explicit.length === 0 ? 'equal-default' : missing.length ? 'partial-auto-fill' : 'manual', error: null };
}
export function weightsAsFractions(symbols, overrides = {}) {
  const result = resolveManualWeights(symbols, overrides);
  return { ...result, fractions: result.valid ? result.symbols.map(s => result.weights[s] / 100) : [] };
}
export function checkSingleAssetCap(resolved, maxWeightPct) {
  if (!resolved.valid) return resolved.error;
  const cap = Number(maxWeightPct);
  if (!Number.isFinite(cap) || cap <= 0 || cap > 100) return '單檔上限必須介於 0～100%';
  const exceed = resolved.symbols.filter(s => resolved.weights[s] > cap + 1e-7);
  return exceed.length ? `${exceed.join('、')} 超過單檔上限 ${cap}%（不會私自重新配置）` : null;
}
