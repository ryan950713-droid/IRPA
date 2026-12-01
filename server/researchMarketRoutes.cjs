"use strict";
// Same Yahoo Finance2 access and daily FX as existing IRPA dailyMarket.
// User selections feed all advanced charts, removing Cloudflare proxy and duplicate fetches.
const express=require("express");
const {loadResearchDaily}=require("./researchDaily.cjs");
const router=express.Router();
router.post("/daily",async(req,res)=>{
 try {
  const b=req.body||{}; const symbols=Array.isArray(b.symbols)?b.symbols:[];
  if(symbols.length<2||symbols.length>15||new Set(symbols).size!==symbols.length)throw Error("需 2～15 檔不重複股票／ETF");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(b.startDate||"")||!/^\d{4}-\d{2}-\d{2}$/.test(b.endDate||"")||b.startDate>=b.endDate)throw Error("日期區間有誤");
  const d=await loadResearchDaily({symbols,startDate:b.startDate,endDate:b.endDate,baseCurrency:b.baseCurrency||"TWD"});
  res.json({success:true,...d});
 }catch(e){console.error("Research daily:",e);res.status(400).json({success:false,error:e.message});}
});
module.exports=router;
