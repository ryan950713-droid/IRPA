'use strict';
// IRPA final live regression test. Does not modify application files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.IRPA_API || 'http://127.0.0.1:3001';
const payload = {
  symbols: ['2317.TW','2330.TW','0050.TW'],
  startDate:'2020-01-01', endDate:'2026-09-30',
  baseCurrency:'TWD', windowMonths:12, maxWeight:0.5,
  riskFreeRate:0.03, budget:1000000, dcaMonths:12,
  includeDailyMDD:true,
  personal:{ A:0.6092, boundary:false, volatilityLimit:0.35 }
};
const report = { time:new Date().toISOString(), api:base, cases:[], warnings:[], summary:{} };
function test(name, fn) {
  try { fn(); report.cases.push({name,status:'PASS'}); console.log('PASS',name); }
  catch(e) { report.cases.push({name,status:'FAIL',reason:e.message}); console.error('FAIL',name, '-',e.message); }
}
function warn(msg){ report.warnings.push(msg); console.warn('WARN',msg); }
function get(obj, path) { return path.reduce((x,k)=>x?.[k],obj); }
async function post(endpoint, body, ms=180000) {
  const rsp=await fetch(`${base}${endpoint}`, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(ms)});
  const raw=await rsp.text(); let j;
  try{ j=JSON.parse(raw); }catch{ throw Error(`${endpoint}: HTTP ${rsp.status}: ${raw.slice(0,250)}`); }
  if(!rsp.ok || j.success!==true)throw Error(`${endpoint}: HTTP ${rsp.status}: ${j.error||'request failed'}`);
  return j;
}
function validWealth(n){ return Number.isFinite(n) && n>0; }
async function main() {
  let health=null;
  try { const r=await fetch(`${base}/api/health`,{signal:AbortSignal.timeout(7000)}); health={status:r.status,ok:r.ok}; }
  catch(e){warn(`Backend /api/health unavailable: ${e.message}`);}
  test('Backend reachable',()=>assert(health?.ok,'127.0.0.1:3001 not reachable / health missing'));
  let research;
  try {research=await post('/api/research/market/daily',Object.fromEntries(Object.entries(payload).filter(([k])=>['symbols','startDate','endDate','baseCurrency'].includes(k))),180000);}
  catch(e){warn(`Research market API: ${e.message}`);}
  test('Shared research daily API',()=>assert(research?.success===true,'No successful shared daily market response'));
  if(research) report.summary.researchTopLevelKeys=Object.keys(research);
  let j;
  try{j=await post('/api/rolling/real',payload,240000);}catch(e){warn(`Rolling API failed: ${e.message}`);}
  if(j) {
    const d=j.data||{}; const m=j.market||{};
    const records=d.records||[];
    report.summary={...report.summary,observations:d.meta?.observations,backtestMonths:d.meta?.backtestMonths,firstHold:records[0]?.holdDate,lastHold:records.at(-1)?.holdDate,dcaMonths:d.cashflow?.meta?.dcaMonths,hasPersonal:!!d.personal,hasPersonalDaily:!!d.personal?.daily,hasDaily:!!d.daily,marketFirstMonth:m.firstMonth,marketLastMonth:m.lastMonth};
    test('80 monthly return observations',()=>assert.equal(d.meta?.observations,80));
    test('68 out-of-sample holding months',()=>assert.equal(d.meta?.backtestMonths,68));
    test('Rolling record count consistent',()=>assert.equal(records.length,68));
    test('Monthly chronology no-lookahead',()=>{assert(records.length>0);for(const rec of records){assert(rec.estimateDate<rec.holdDate,`${rec.estimateDate} !< ${rec.holdDate}`);} });
    test('DCA 12 installments kept',()=>assert.equal(d.cashflow?.meta?.dcaMonths,12));
    for(const method of ['gmv','tangency','equal']) for(const mode of ['lump','dca']) {
      test(`${method} ${mode} monthly ending wealth`,()=>assert(validWealth(get(d,['cashflow','strategies',method,mode,'stats','finalWealth']))));
      test(`${method} ${mode} daily MDD`,()=>assert(Number.isFinite(get(d,['daily','strategies',method,mode,'dailyMDD']))));
      test(`${method} ${mode} daily vs monthly end wealth`,()=>{
        const mon=get(d,['cashflow','strategies',method,mode,'stats','finalWealth']);
        const day=get(d,['daily','strategies',method,mode,'finalWealth']);
        assert(validWealth(day)&&validWealth(mon));
        assert(Math.abs(day-mon)<=Math.max(2,Math.abs(mon)*0.0001),`difference=${(day-mon).toFixed(2)}`);
      });
    }
    test('Personal Rolling returned',()=>assert(d.personal?.records?.length>0,'Personal records missing'));
    test('Personal Rolling same horizon',()=>assert.equal(d.personal?.records?.length,records.length));
    for(const mode of ['lump','dca']) {
      test(`Personal ${mode} monthly stats`,()=>assert(validWealth(get(d,['personal','strategies',mode,'stats','finalWealth']))));
      test(`Personal ${mode} daily MDD`,()=>assert(Number.isFinite(get(d,['personal','daily','strategies',mode,'dailyMDD']))));
      test(`Personal ${mode} daily vs monthly wealth`,()=>{
        const mon=get(d,['personal','strategies',mode,'stats','finalWealth']);
        const day=get(d,['personal','daily','strategies',mode,'finalWealth']);
        assert(validWealth(day)&&validWealth(mon));
        assert(Math.abs(day-mon)<=Math.max(2,Math.abs(mon)*0.0001),`difference=${(day-mon).toFixed(2)}`);
      });
    }
    test('Personal weight caps and cash accounting',()=>{
      for(const [i,rec] of d.personal.records.entries()) {
        const o=rec.personal || rec;
        const w=o.weights || o.riskyWeights || o.optimal?.weights;
        if(!Array.isArray(w)) throw Error(`Unknown personal weight schema at index ${i}: ${Object.keys(o).join(',')}`);
        assert(w.every(v=>Number.isFinite(v)&&v>=-1e-6&&v<=0.500001),`cap violated index ${i}`);
        assert(w.reduce((a,b)=>a+b,0)<=1.000001,`leveraged weights index ${i}`);
      }
    });
  } else {
    test('Live rolling endpoint',()=>assert.fail('No successful rolling API result'));
  }
  const out=path.join(process.cwd(),'irpa-final-qa-report.json');
  const passed=report.cases.filter(x=>x.status==='PASS').length;
  const failed=report.cases.filter(x=>x.status==='FAIL').length;
  report.summary={...report.summary,passed,failed,warnings:report.warnings.length};
  fs.writeFileSync(out,JSON.stringify(report,null,2),'utf8');
  console.log(`\nRESULT: ${passed} passed, ${failed} failed, ${report.warnings.length} warning(s).`);
  console.log('REPORT:',out);
  if(failed)process.exitCode=1;
}
main().catch(e=>{console.error('FATAL',e.stack||e); process.exitCode=1;});
