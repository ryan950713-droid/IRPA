"use strict";
const assert=require('node:assert/strict');
const {simulateDailyDrawdown,calcMDD}=require('./dailyDrawdownEngine.cjs');
const {simulateCashflows,xirr}=require('./cashflowEngine.cjs');
const equal=[.5,.5];
const dates=['2026-01-31','2026-02-28','2026-03-31','2026-04-30'];
const monthlyReturns=[[0,0],[.1,.1],[0,0],[-.05,-.05]];
const records=dates.slice(1).map((d,i)=>({estimateDate:dates[i],holdDate:d,weights:{gmv:equal,tangency:equal,equal:equal}}));
for(const count of [1,2,3]) {
  const result=simulateCashflows({dates,monthlyReturns,records,budget:1200,dcaMonths:count,riskFreeRate:0});
  for(const method of ['gmv','tangency','equal']) {
    const {lump,dca}=result.strategies[method];
    assert(Math.abs(lump.curves[0].total-1200)<1e-8);
    assert(Math.abs(dca.curves[0].total-1200)<1e-8);
    assert(Math.abs(dca.curves.at(-1).cash)<1e-8);
    for(const p of dca.curves) assert(Math.abs(p.invested+p.cash-p.total)<1e-8);
    if(count===1) assert(Math.abs(lump.stats.finalWealth-dca.stats.finalWealth)<1e-8);
    for(const p of dca.curves) assert(p.total>=0);
  }
}
// Two identical assets: price rises midmonth then crashes and recovers by month-end.
const dailyPrices=[
 {date:'2026-01-31',values:[100,100]},
 {date:'2026-02-10',values:[110,110]},
 {date:'2026-02-17',values:[70,70]},
 {date:'2026-02-28',values:[110,110]},
 {date:'2026-03-31',values:[110,110]},
 {date:'2026-04-30',values:[104.5,104.5]},
];
const d=simulateDailyDrawdown({dailyPrices,records,budget:1200,dcaMonths:2});
const gmvL=d.strategies.gmv.lump;
assert(Math.abs(gmvL.finalWealth-1254)<1e-8);
assert(Math.abs(gmvL.dailyMDD-(70/110-1))<1e-8);
assert(gmvL.dailyMDD < -.3);
assert(Math.abs(d.strategies.gmv.dca.finalWealth-1197)<1e-8);
assert(d.strategies.gmv.dca.dailyMDD<0);
assert.equal(gmvL.peakDate,'2026-02-10');
assert.equal(gmvL.troughDate,'2026-02-17');
assert(Math.abs(xirr([{date:'2025-01-01',amount:-1000},{date:'2026-01-01',amount:1100}])-.10007)<.0002);
console.log('PASS: DCA capital conservation, DCA(1)=lump, daily shares, daily MDD, XIRR');
