const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseArgs,validateDate,normalizeQuotes}=require('../tools/sync-from-local.cjs');
test('parses CLI arguments',()=>assert.deepEqual(parseArgs(['--symbols','AAPL,QQQ','--from','2020-01-01']),{symbols:'AAPL,QQQ',from:'2020-01-01'}));
test('rejects invalid dates',()=>assert.throws(()=>validateDate('2025-02-30')));
test('sorts, deduplicates, filters and prefers adjusted close',()=>{
 const out=normalizeQuotes([{date:new Date('2024-01-03'),close:25,adjclose:23,volume:100},{date:new Date('2024-01-02'),close:20,adjclose:18},{date:new Date('2026-01-02'),close:28}], '2024-01-01','2024-12-31');
 assert.deepEqual(out.rows.map(x=>[x.date,x.price]),[['2024-01-02',18],['2024-01-03',23]]);
 assert.equal(out.usedUnadjusted,0);
});
test('warns when adjustment is missing',()=>assert.equal(normalizeQuotes([{date:new Date('2024-01-02'),close:15}], '2024-01-01','2024-12-31').usedUnadjusted,1));
