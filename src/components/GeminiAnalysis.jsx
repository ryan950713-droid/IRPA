import { useEffect, useState } from "react";
const box = {background:"#262626",color:"#e5e7eb",border:"1px solid #404040",borderRadius:12,padding:16,marginTop:18};
const button = {background:"#2563eb",border:0,borderRadius:8,color:"white",padding:"10px 16px",cursor:"pointer"};
const finite = x => typeof x === "number" && Number.isFinite(x) ? x : null;
export default function GeminiAnalysis({ riskProfile, personalResult, personalBacktest, suitability }) {
  const [busy,setBusy] = useState(false);
  const [report,setReport] = useState("");
  const [error,setError] = useState("");
  const [permission,setPermission] = useState(false);
  const [service,setService] = useState({checking:true,configured:false,error:""});
  const refreshService = async () => {
    setService({checking:true,configured:false,error:""});
    try {
      const res = await fetch("/api/ai/status", {cache:"no-store"});
      const data = await res.json();
      if (!res.ok || !data.success) throw Error(data.error || `HTTP ${res.status}`);
      setService({checking:false,configured:!!data.configured,error:""});
    } catch(e) { setService({checking:false,configured:false,error:"無法確認 AI 服務狀態，請檢查後端或路由。"}); }
  };
  useEffect(() => { refreshService(); }, []);
  const canRun = !!riskProfile && service.configured;
  const execute = async () => {
    setBusy(true);setError("");setReport("");
    try {
      if (!permission) throw Error("請先確認同意將彙總分析資料傳送至 Gemini");
      if (!service.configured) throw Error("Gemini 尚未在正在執行的 Node 後端設定 API 金鑰");
      const daily = personalBacktest?.data?.personal?.daily?.strategies;
      const lump = personalBacktest?.data?.personal?.strategies?.lump?.stats;
      const dca = personalBacktest?.data?.personal?.strategies?.dca?.stats;
      const summary = {
        risk:{ ceWan:riskProfile.ce == null ? null : finite(Number(riskProfile.ce)),riskPremiumWan:riskProfile.riskPremium == null ? null : finite(Number(riskProfile.riskPremium)),riskAttitude:String(riskProfile.riskAttitude||"未提供"),inconsistent:!!riskProfile.inconsistent,manualCeOverride:!!riskProfile.manualCeOverride },
        portfolio:personalResult?{ exposure:finite(personalResult.optimal?.exposure),cashWeight:finite(personalResult.optimal?.cashWeight),weights:(personalResult.market?.assetNames||[]).map((ticker,i)=>({ticker,weight:finite(personalResult.optimal?.weights?.[i])})),estimatedAnnualReturn:finite(personalResult.optimal?.annualReturn),estimatedVolatility:finite(personalResult.optimal?.volatility)}:null,
        backtest:personalBacktest?.data?.personal?{months:personalBacktest.data.personal.meta?.months,firstHold:personalBacktest.data.personal.records?.[0]?.holdDate,lastHold:personalBacktest.data.personal.records?.at(-1)?.holdDate,lump:{finalWealth:finite(lump?.finalWealth),cagr:finite(lump?.cagr),monthlyMDD:finite(lump?.monthlyMDD),dailyMDD:finite(daily?.lump?.dailyMDD)},dca:{finalWealth:finite(dca?.finalWealth),cagr:finite(dca?.cagr),monthlyMDD:finite(dca?.monthlyMDD),dailyMDD:finite(daily?.dca?.dailyMDD)}}:null,
        suitability:{lossTolerancePct:suitability?.lossTolerancePct===""?null:finite(Number(suitability?.lossTolerancePct)),investmentHorizonYears:suitability?.investmentHorizonYears===""?null:finite(Number(suitability?.investmentHorizonYears)),nearTermFundsNeeded:!!suitability?.nearTermFundsNeeded}
      };
      const res=await fetch("/api/ai/interpret",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({summary})});
      const data=await res.json();
      if(!res.ok || !data.success) throw Error(data.error||`AI 回應失敗（HTTP ${res.status}）`);
      setReport(data.report||"");
    } catch(e) {setError(e.message||"AI 分析失敗");}
    finally {setBusy(false);}
  };
  return <section style={box}>
    <h3 style={{marginTop:0}}>Gemini AI｜個人投資風險報告解讀</h3>
    <p style={{fontSize:13,color:"#a3a3a3"}}>AI 只解釋 IRPA 已計算的彙總資訊，不重新計算 CE、權重或回測，也不會下單。內容可能出錯，請以原始數據為準。</p>
    <label style={{display:"flex",alignItems:"flex-start",gap:10,margin:"12px 0",fontSize:13}}><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/><span>我同意將本次 CE／風險分類、持倉比例、回測績效與可接受虧損摘要傳送至 Google Gemini。未提供姓名、原問卷逐題答案、現金餘額與必要支出。</span></label>
    <p role="status" style={{fontSize:13,color:service.configured?"#86efac":"#fbbf24"}}>{service.checking ? "檢查 Gemini 服務中…" : service.configured ? "Gemini 金鑰已載入後端；可嘗試產生解讀。" : service.error || "Gemini 尚未啟用：目前 Node 後端未讀到 GEMINI_API_KEY。設定後請重新啟動後端。"}</p>
    {!service.configured && <button type="button" onClick={refreshService} disabled={service.checking} style={{...button,background:"#404040",marginBottom:10}}>重新檢查 AI 連線</button>}
    <button type="button" style={{...button,opacity:busy||!permission||!canRun?0.5:1}} disabled={busy||!permission||!canRun} onClick={execute}>{busy?"Gemini 分析中…":"產生 AI 解讀"}</button>
    {error&&<p role="alert" style={{color:"#f87171"}}>{error}</p>}
    {report&&<div style={{whiteSpace:"pre-wrap",lineHeight:1.7,borderTop:"1px solid #404040",marginTop:16,paddingTop:16}}>{report}</div>}
  </section>;
}
