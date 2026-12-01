"use strict";
const assert=require("node:assert/strict");
const {calculateRollingPortfolio,projectCapped}=require("./rollingEngine.cjs");
const symbols=["AAA","BBB","CCC"];
const dates=Array.from({length:50},(_,i)=>{
 const d=new Date(Date.UTC(2020,0,31));d.setUTCMonth(d.getUTCMonth()+i);return d.toISOString().slice(0,10);
});
// Deterministic synthetic test data ONLY (never sent to the IRPA UI).
const returns=dates.map((_,i)=>[0.01+0.02*Math.sin(i*0.5),0.009+0.015*Math.cos(i*0.4),0.007+0.018*Math.sin(i*0.3+1)]);
const input={symbols,dates,monthlyReturns:returns,windowMonths:12,riskFreeRate:0.02,maxWeight:0.4};
const a=calculateRollingPortfolio(input);
assert.equal(a.records.length,38);
for (const item of a.records) {
 assert.ok(item.trainingEnd<item.holdDate);
 for(const ws of Object.values(item.weights)) {
  assert.ok(Math.abs(ws.reduce((x,y)=>x+y,0)-1)<1e-7);
  assert.ok(ws.every(w=>w>=-1e-9 && w<=0.40000001));
 }
}
const changed=returns.map((row,i)=>i===49?[0.8,-0.8,0.1]:row);
const b=calculateRollingPortfolio({...input,monthlyReturns:changed});
// Changing last month's REALIZED returns cannot change a weight estimated before last month.
assert.deepEqual(a.records[0].weights,b.records[0].weights);
assert.deepEqual(a.records.at(-1).weights,b.records.at(-1).weights);
assert.notEqual(a.curves.at(-1).gmv,b.curves.at(-1).gmv);
assert.throws(()=>calculateRollingPortfolio({...input,maxWeight:0.3}),/上限不可行/);
assert.ok(projectCapped([0.9,-0.2,0.3],0.4).every(w=>w<=0.40000001));
console.log('PASS: 38 out-of-sample months, caps, sum-to-1, future-leakage, invalid caps');
