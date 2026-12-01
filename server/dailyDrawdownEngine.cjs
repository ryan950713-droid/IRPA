"use strict";
// Pure daily mark-to-market simulator. All dailyPrices are adjusted and FX-converted
// to the same base currency, aligned on an as-of calendar, with no look-ahead.
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const total = a => a.reduce((s, x) => s + x, 0);
const strategies = ["gmv", "tangency", "equal"];
function calcMDD(points) {
  let peak = -Infinity, mdd = 0, peakDate = null, troughDate = null, recoveringPeak = null;
  for (const p of points) {
    if (p.total > peak) { peak = p.total; recoveringPeak = p.date; }
    const decline = p.total / peak - 1;
    if (decline < mdd) { mdd = decline; peakDate = recoveringPeak; troughDate = p.date; }
  }
  return { dailyMDD: mdd, peakDate, troughDate };
}
/**
 * dailyPrices: [{date:'YYYY-MM-DD',values:[adjusted-base-ccy prices]}]
 * records: rolling records with estimateDate, holdDate, and weights.
 * Each holding month starts immediately AFTER estimateDate and ends at holdDate.
 * Funds contribute on estimateDate. Rebalance at each estimateDate using the
 * marks at the close of that date; then hold actual asset units, NOT constant
 * portfolio weights, within the month. DCA cash earns zero.
 * Required: each estimateDate and holdDate must have a price row. The daily
 * market loader should insert a verified month-end as-of snapshot if needed.
 */
function simulateDailyDrawdown({dailyPrices, records, budget = 1_000_000, dcaMonths = 12}) {
  assert(Array.isArray(records) && records.length > 0, "缺少 Rolling 權重紀錄");
  assert(Number.isFinite(budget) && budget > 0, "預算無效");
  assert(Number.isInteger(dcaMonths) && dcaMonths >= 1 && dcaMonths <= records.length, "DCA 期數無效");
  assert(Array.isArray(dailyPrices) && dailyPrices.length >= 2, "缺少日資料");
  const n = records[0].weights.gmv.length;
  let prev = "";
  for (const row of dailyPrices) {
    assert(/^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date > prev, "日資料日期重複或未排序");
    assert(Array.isArray(row.values) && row.values.length === n && row.values.every(x => Number.isFinite(x) && x > 0), "日資料價格缺漏");
    prev = row.date;
  }
  const dateMap = new Map(dailyPrices.map((row,i) => [row.date,i]));
  for (let i=0; i<records.length; i++) {
    const r=records[i];
    assert(dateMap.has(r.estimateDate) && dateMap.has(r.holdDate), `缺少估計／持有月末日價格：${r.estimateDate} / ${r.holdDate}`);
    assert(r.estimateDate < r.holdDate, "月末日期順序不正確");
    if (i) assert(records[i-1].holdDate === r.estimateDate, "月份權重紀錄不連續");
    for (const key of strategies) {
      const w = r.weights?.[key];
      assert(Array.isArray(w) && w.length===n && w.every(x => Number.isFinite(x) && x >= -1e-10) && Math.abs(total(w)-1)<1e-6, "權重非法");
    }
  }
  const start = dateMap.get(records[0].estimateDate);
  const end = dateMap.get(records.at(-1).holdDate);
  const output = {};
  for (const strategy of strategies) {
    output[strategy] = {};
    for (const mode of ["lump", "dca"]) {
      let cash=budget, units=Array(n).fill(0);
      const points=[];
      let month=0;
      for (let day=start; day<=end; day++) {
        const row=dailyPrices[day];
        // Trade at prior month's close; this is the valuation baseline for the
        // next month. No future holding-month return is used in the rebalance.
        if (month<records.length && row.date===records[month].estimateDate) {
          const w=records[month].weights[strategy];
          const contribution = mode==="lump" ? (month===0?budget:0) :
            (month<dcaMonths ? (month===dcaMonths-1?cash:budget/dcaMonths) : 0);
          cash -= contribution;
          const investedBefore = total(units.map((u,j)=>u*row.values[j]));
          const investedAfter = investedBefore + contribution;
          units=w.map((weight,j)=>investedAfter*weight/row.values[j]);
          month++;
        }
        const invested=total(units.map((u,j)=>u*row.values[j]));
        points.push({date:row.date,total:cash+invested,invested,cash});
      }
      const dd=calcMDD(points);
      output[strategy][mode]={...dd,points,finalWealth:points.at(-1).total};
    }
  }
  return {meta:{budget,dcaMonths,priceDays:end-start+1,frequency:"daily-mark-to-market",assumptions:["每日按實際調整及換匯收盤價盯市","每月估計日收盤後重新配置","持有月份內固定股數","DCA 未投入現金報酬率為 0%","未計交易成本及稅費"]},strategies:output};
}
module.exports={calcMDD,simulateDailyDrawdown};
