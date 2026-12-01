import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMarketDataClient} from '../server/marketData.mjs';
const sample={chart:{result:[{timestamp:[1609459200,1609545600],indicators:{adjclose:[{adjclose:[100,102]}],quote:[{close:[99,101],volume:[1000,2000]}]}}]}};
test('Market data: concurrent duplicate requests share one Yahoo fetch',async()=>{
 let calls=0;
 const client=createMarketDataClient({fetchImpl:async()=>{calls++;return {ok:true,status:200,json:async()=>sample}},sleep:async()=>{},delayMs:0});
 const [a,b]=await Promise.all([client.history('2317.TW','2020-01-01','2022-01-01'),client.history('2317.TW','2020-01-01','2022-01-01')]);
 assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a[0].price,100);
 await client.history('2317.TW','2020-01-01','2022-01-01');assert.equal(calls,1);assert.equal(client.stats().cacheHits,1);
});
test('Market data: PostgreSQL cache can survive new client instance',async()=>{
 const db=new Map();let requests=0;
 const pool={query:async(sql,params)=>{
   if(sql.startsWith('SELECT')){const x=db.get(params[0]);return {rows:x?[{payload:{rows:x.rows},fetched_at:x.at}]:[]};}
   if(sql.startsWith('INSERT')){db.set(params[0],{rows:JSON.parse(params[1]).rows,at:new Date()});return {rows:[]};}
   throw Error('unexpected SQL');
 }};
 const fetchImpl=async()=>{requests++;return {ok:true,status:200,json:async()=>sample}};
 const first=createMarketDataClient({pool,fetchImpl,sleep:async()=>{},delayMs:0});
 await first.history('0050.TW','2020-01-01','2022-01-01');
 const second=createMarketDataClient({pool,fetchImpl,sleep:async()=>{},delayMs:0});
 const result=await second.history('0050.TW','2020-01-01','2022-01-01');
 assert.equal(result.length,2);assert.equal(requests,1);assert.equal(second.stats().dbHits,1);
});
test('Market data: 429 causes bounded retry, no synthetic output',async()=>{
 let count=0;
 const client=createMarketDataClient({fetchImpl:async()=>{count++;return {status:429,ok:false,headers:{get:()=>null}}},sleep:async()=>{},delayMs:0});
 await assert.rejects(client.history('SPY','2020-01-01','2022-01-01'),/Yahoo HTTP 429/);
 assert.equal(count,1);assert.equal(client.stats().throttled,1);
});
