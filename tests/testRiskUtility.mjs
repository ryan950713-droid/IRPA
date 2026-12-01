import assert from 'node:assert/strict';
import {fitCARA,gambleCE,personalizedPortfolio} from '../src/lib/riskUtility.mjs';
for(const ce of [10,60,100,140,190]){
  const a=fitCARA(ce);
  assert.ok(Math.abs(gambleCE(a)-ce)<1e-5,`CE round trip ${ce}`);
}
assert.ok(fitCARA(60)>0 && fitCARA(140)<0);
const assets=[{name:'A',expectedReturn:0.08},{name:'B',expectedReturn:0.14},{name:'C',expectedReturn:0.1}];
const covariance=[[.02,.005,.004],[.005,.08,.01],[.004,.01,.04]];
for(const ce of [60,100,140]){
  const r=personalizedPortfolio({assets,covariance,ce,maxWeight:.5,referenceWealth:200,volatilityLimit:.25});
  assert.ok(r.optimal.volatility<=.25000001);
  assert.ok(r.optimal.riskAssetWeights.every(x=>x<=.500001&&x>=-1e-8));
  assert.ok(Math.abs(r.optimal.weights.reduce((s,x)=>s+x,0)+r.optimal.cashWeight-1)<1e-7);
  assert.ok(r.frontier.length>2);
}
const zero = personalizedPortfolio({assets,covariance,ce:0,maxWeight:.5,referenceWealth:200,volatilityLimit:.25});
assert.equal(zero.calibration.boundaryCase,'CE_AT_LOWER_OUTCOME');
assert.equal(zero.calibration.localRelativeA,null);
assert.equal(zero.optimal.cashWeight,1);
assert.equal(zero.optimal.exposure,0);
assert.equal(zero.optimal.volatility,0);
assert.ok(zero.optimal.weights.every(x=>x===0));
assert.throws(()=>personalizedPortfolio({assets,covariance,ce:140,maxWeight:.2}),/上限/);
console.log('PASS: CE 0 endpoint; CE->CARA round-trip; A signs; frontier; weights/cash/volatility constraints');
