"use strict";
const assert=require('node:assert/strict');
const {calculateRollingPortfolio}=require('../server/rollingEngine.cjs');
const {personalizedRolling,pickPersonalWeights,personalDaily}=require('../server/personalRolling.cjs');
const n=44,dates=[],monthlyReturns=[];
for(let i=0;i<n;i++){
  const d=new Date(Date.UTC(2022,0+i+1,0)).toISOString().slice(0,10);
  dates.push(d);
  monthlyReturns.push([0.01+0.02*Math.sin(i),0.018+0.012*Math.cos(i/3),0.008+0.015*Math.sin(i/4)]);
}
const windowMonths=12,budget=100000,dcaMonths=12,riskFreeRate=.03,maxWeight=.5;
const base=calculateRollingPortfolio({symbols:['A','B','C'],dates,monthlyReturns,windowMonths,riskFreeRate,maxWeight});
for(const config of [{A:0.5,volatilityLimit:0.2},{A:-0.7,volatilityLimit:0.2},{A:0,volatilityLimit:.35},{A:null,boundary:true,volatilityLimit:.35}]){
  const result=personalizedRolling({dates,monthlyReturns,records:base.records,windowMonths,riskFreeRate,maxWeight,personal:config,budget,dcaMonths});
  assert.equal(result.records.length,n-windowMonths);
  for(const rec of result.records){
    const risky=rec.weights.reduce((s,x)=>s+x,0);
    assert.ok(Math.abs(risky+rec.cashWeight-1)<1e-6);
    assert.ok(rec.weights.every(x=>x>=-1e-9 && x<=1+1e-9));
    assert.ok(rec.estimatedVolatility<=config.volatilityLimit+1e-9);
    if(config.boundary)assert.equal(risky,0);
  }
  for(const mode of ['lump','dca']){
    assert.ok(result.strategies[mode].stats.finalWealth>0);
    assert.equal(result.strategies[mode].curves.length,base.records.length+1);
  }
  const first=personalizedRolling({dates,monthlyReturns,records:base.records,windowMonths,riskFreeRate,maxWeight,personal:config,budget,dcaMonths:1});
  assert.ok(Math.abs(first.strategies.dca.stats.finalWealth-first.strategies.lump.stats.finalWealth)<1e-6);
}
// No look-ahead: shock final realized month, earlier weights must remain identical.
const shocked=monthlyReturns.map(r=>r.slice());shocked.at(-1)[0]=0.9;
const modified=calculateRollingPortfolio({symbols:['A','B','C'],dates,monthlyReturns:shocked,windowMonths,riskFreeRate,maxWeight});
const cfg={A:0.5,volatilityLimit:.4};
const x=personalizedRolling({dates,monthlyReturns,records:base.records,windowMonths,riskFreeRate,maxWeight,personal:cfg,budget,dcaMonths});
const y=personalizedRolling({dates,monthlyReturns:shocked,records:modified.records,windowMonths,riskFreeRate,maxWeight,personal:cfg,budget,dcaMonths});
assert.deepEqual(x.records.map(r=>r.weights),y.records.map(r=>r.weights));
// Monthly/daily exact when returns occur on the month-end dates, and all interim prices carry forward.
const initial=[100,100,100],dailyPrices=[{date:base.records[0].estimateDate,values:initial.slice()}];
let running=initial.slice();
const initialIndex=dates.indexOf(base.records[0].estimateDate);
for(let i=initialIndex+1;i<dates.length;i++){
  running=running.map((v,j)=>v*(1+monthlyReturns[i][j]));
  dailyPrices.push({date:dates[i],values:[...running]});
}
const pd=personalDaily({dailyPrices,records:base.records.map((r,i)=>({...r,personal:x.records[i]})),budget,dcaMonths});
for(const mode of ['lump','dca']){
  assert.ok(Math.abs(pd.strategies[mode].finalWealth-x.strategies[mode].stats.finalWealth)<1e-5,'monthly/daily wealth mismatch');
}
console.log('PASS: Personal rolling no-lookahead, CE=0 cash boundary, exposure/vol caps, DCA=1, monthly/daily wealth');
