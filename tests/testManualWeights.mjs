import assert from 'node:assert/strict';
import {resolveManualWeights,weightsAsFractions,checkSingleAssetCap} from '../src/lib/manualWeights.mjs';
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, `${a} != ${b}`);
for (const n of [1,2,3,4,7,10]) {
 const x=resolveManualWeights(Array.from({length:n},(_,i)=>`T${i}`));
 assert.equal(x.source,'equal-default');assert.equal(x.valid,true);close(x.total,100);
 for (const s of x.symbols) close(x.weights[s],100/n);
}
const p=resolveManualWeights('A,B,C',{A:'40'});close(p.weights.A,40);close(p.weights.B,30);close(p.weights.C,30);assert.equal(p.source,'partial-auto-fill');
const x=resolveManualWeights('A,B,C',{A:'40',B:'30',C:'30'}); assert.equal(x.source,'manual');
assert.equal(resolveManualWeights('A,B',{A:'70',B:'50'}).valid,false);
assert.equal(resolveManualWeights('A,B',{A:'10',B:'20'}).valid,false);
assert.equal(resolveManualWeights('A,B',{A:'abc'}).valid,false);
assert.equal(resolveManualWeights('A,A,B').symbols.length,2);
close(weightsAsFractions('A,B,C').fractions.reduce((a,b)=>a+b,0),1);
assert.match(checkSingleAssetCap(resolveManualWeights('A,B,C'),30),/超過/);
assert.equal(checkSingleAssetCap(resolveManualWeights('A,B,C'),50),null);
console.log('PASS: equal defaults, partial entry, explicit weights, precision and cap warning');
