'use strict';
// Run with: node tests/check-integration.cjs
const assert = require('node:assert/strict');
const base = process.env.IRPA_API || 'http://127.0.0.1:3001';
(async () => {
  const payload = {
    symbols: ['2317.TW', '2330.TW', '0050.TW'],
    startDate: '2020-01-01', endDate: '2026-09-30',
    baseCurrency: 'TWD', windowMonths: 12,
    maxWeight: 0.5, riskFreeRate: 0.03,
    budget: 1000000, dcaMonths: 12,
    includeDailyMDD: false
  };
  const response = await fetch(`${base}/api/rolling/real`, {
    method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify(payload), signal: AbortSignal.timeout(120000)
  });
  const json = await response.json();
  assert.equal(response.ok, true, json?.error || `HTTP ${response.status}`);
  assert.equal(json.success, true);
  const d = json.data;
  assert(Array.isArray(d.records) && Array.isArray(d.curves), 'Missing rolling series');
  assert(d.meta.observations >= 70, `Only ${d.meta.observations} monthly returns: investigate market diagnostics`);
  assert.equal(d.meta.backtestMonths, d.meta.observations - 12);
  assert.equal(d.records.length, d.meta.backtestMonths);
  assert(d.records[0].holdDate > d.records[0].estimateDate, 'Lookahead/hold date ordering failure');
  assert(d.cashflow, 'Cashflow missing');
  const budget=payload.budget;
  for (const method of ['gmv','tangency','equal']) {
    const lump=d.cashflow.strategies?.[method]?.lump?.stats?.finalWealth;
    const dca=d.cashflow.strategies?.[method]?.dca?.stats?.finalWealth;
    assert(Number.isFinite(lump) && lump>0 && Number.isFinite(dca) && dca>0,
      `Invalid cashflow final wealth for ${method}`);
  }
  console.log('PASS live IRPA integration', JSON.stringify({
    observedMonths:d.meta.observations,
    backtestMonths:d.meta.backtestMonths,
    firstHold:d.records[0]?.holdDate,
    lastHold:d.records.at(-1)?.holdDate,
    dcaMonths:json.data.cashflow?.meta?.dcaMonths
  },null,2));
  console.log('NOTE: Personal CE/A and daily prices require separate live scenario checks.');
})().catch(e => { console.error('FAIL live IRPA integration:',e.message); process.exitCode=1; });
