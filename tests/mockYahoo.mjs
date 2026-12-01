// Test fixture ONLY. Never loaded by production npm start.
globalThis.fetch=async input=>{
 const url=new URL(String(input)),ticker=decodeURIComponent(url.pathname.split('/').at(-1));
 const timestamps=[],adjclose=[],close=[],volume=[];
 for(let i=0;i<45*31;i++){
   const date=new Date(Date.UTC(2020,11,20+i));
   if([0,6].includes(date.getUTCDay()))continue;
   timestamps.push(Math.floor(date.getTime()/1000));
   const price=(ticker==='2317.TW'?90:100)*Math.pow(1.0003,i)*(1+0.02*Math.sin(i*(ticker==='2317.TW'?.03:.02)));
   adjclose.push(price);close.push(price);volume.push(1000000+i*1000);
 }
 return {ok:true,json:async()=>({chart:{result:[{timestamp:timestamps,indicators:{adjclose:[{adjclose}],quote:[{close,volume}]}}]}})};
};
