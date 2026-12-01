import { lazy, Suspense, useState } from "react";
import { personalizedPortfolio } from "../lib/riskUtility.mjs";
import SharedResearchControls from "./SharedResearchControls";
import RiskAssessment from "./RiskAssessment";
import RiskProfileEditor from "./RiskProfileEditor";
import PortfolioRecommendation from "./PortfolioRecommendation";
import PortfolioTournament from "./PortfolioTournament";
import PortfolioMemoryLibrary from "./PortfolioMemoryLibrary";
import { recordPortfolioBacktest } from "../lib/portfolioMemory.mjs";
import MultiAssetPortfolio from "./MultiAssetPortfolio";
import MarketDataWorkspace from "./MarketDataWorkspace";
import BacktestWorkspace from "./BacktestWorkspace";
import PersonalUtilityPortfolio from "./PersonalUtilityPortfolio";
import { suitabilityAnalysis } from "./PersonalSuitability";
import "./AnalysisWorkspace.css";
// 原第六頁的八個分析單元分散進既有三個主分頁；只在首次使用時載入。
const AdvancedPortfolioResearch = lazy(() => import("./AdvancedPortfolioResearch"));

const tabs = [
  { id: "assessment", label: "風險偏好評估" },
  { id: "market", label: "市場資料分析" },
  { id: "portfolio", label: "最適投資組合" },
  { id: "backtest", label: "績效模擬與回測" },
  { id: "report", label: "個人化報告" }
];

export default function AnalysisWorkspace() {
  const [activeTab, setActiveTab] = useState("assessment");
  // 一旦進入相關分頁，就維持研究模組掛載以保留分析結果。
  const [researchEnabled, setResearchEnabled] = useState(false);
  function navigateTab(tab) {
    setActiveTab(tab);
    if (["market","portfolio","backtest"].includes(tab)) setResearchEnabled(true);
  }
  const [riskProfile, setRiskProfile] = useState(null);
  const [riskHistory,setRiskHistory] = useState([]);
  const [apiStatus, setApiStatus] = useState("");
  const [portfolioResult, setPortfolioResult] = useState(null);
  const [marketDataResult, setMarketDataResult] = useState(null);
  const [personalResult, setPersonalResult] = useState(null);
  const [personalBacktest,setPersonalBacktest] = useState(null);
  // Save every successful personalized rolling run immediately, not when report is opened.
  function handlePersonalBacktestResult(result) {
    setPersonalBacktest(result);
    const outcome = recordPortfolioBacktest(result, sharedSettings, personalResult, suitability);
    if (!outcome.saved) {
      console.warn("[IRPA] 組合紀錄未儲存：", outcome.reason);
      setMemoryMessage("本次回測未存入記憶庫：" + outcome.reason);
    } else {
      setMemoryMessage(outcome.duplicated
        ? `相同回測已存在（目前 ${outcome.count} 筆）`
        : `已成功儲存投資組合（目前 ${outcome.count} 筆）`);
    }
  }
  const [memoryMessage, setMemoryMessage] = useState("");
  const [researchComparison, setResearchComparison] = useState(null);
  const [sharedSettings,setSharedSettings]=useState({symbols:"2317.TW, 2330.TW, 0050.TW",startDate:"2020-01-01",endDate:new Date().toISOString().slice(0,10),baseCurrency:"TWD",riskFreePct:"3",maxWeightPct:"50",windowMonths:"12",weights:{}});
  const [quickStatus,setQuickStatus]=useState("");
  const [quickRunning,setQuickRunning]=useState(false);
  // 快速測試只整合第三頁既有的三步計算，不執行 Rolling、不自動存檔。
  async function runQuickPortfolio(){
    if(quickRunning)return;
    setQuickRunning(true);
    setQuickStatus("正在取得核心市場資料…");
    setPortfolioResult(null);
    setMarketDataResult(null);
    setPersonalResult(null);
    setPersonalBacktest(null);
    try{
      const symbols=[...new Set(String(sharedSettings.symbols||"").toUpperCase().split(/[,，;；\s]+/).filter(Boolean))];
      const maxWeight=Number(sharedSettings.maxWeightPct)/100;
      const rf=Number(sharedSettings.riskFreePct)/100;
      if(symbols.length<2||symbols.length>30)throw Error("請輸入 2～30 檔股票或 ETF");
      if(!Number.isFinite(rf))throw Error("無風險利率不正確");
      if(!(maxWeight>0&&maxWeight<=1))throw Error("單檔權重上限必須介於 0%～100%");
      if(!sharedSettings.startDate||!sharedSettings.endDate||sharedSettings.startDate>=sharedSettings.endDate)throw Error("請檢查起訖日期");
      const resp=await fetch("/api/portfolio/real",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbols,startDate:sharedSettings.startDate,endDate:sharedSettings.endDate,baseCurrency:sharedSettings.baseCurrency,riskFreeRate:rf})});
      const raw=await resp.text();let market;
      try{market=JSON.parse(raw)}catch{throw Error(`市場資料無法解析（HTTP ${resp.status}）`)}
      if(!resp.ok||market?.success!==true)throw Error(market?.error||`核心市場資料取得失敗（HTTP ${resp.status}）`);
      if(!market.market?.assets||!market.market?.covariance||!market.data)throw Error("市場資料缺少最佳化所需欄位");
      // 與第三頁「計算真實效率前緣」共享同一份回應與繪圖資料。
      setMarketDataResult(market);
      setPortfolioResult(market);
      setQuickStatus("核心市場資料與真實效率前緣已完成；正在計算個人效用最適組合…");
      const ce=Number(riskProfile?.ce);
      if(riskProfile?.ce===null||riskProfile?.ce===undefined||!Number.isFinite(ce)){
        setQuickStatus("市場資料與效率前緣已完成。個人效用需要 CE：請到第一頁完成評估，或第三頁使用 CE 情境試算。");
        setActiveTab("portfolio");
        return;
      }
      // 與既有個人效用計算共用數學引擎；問卷不一致只顯示警示，不阻止研究情境試算。
      const result=personalizedPortfolio({assets:market.market.assets,covariance:market.market.covariance,riskFreeRate:Number(market.data.riskFreeRate??rf),ce,referenceWealth:200,maxWeight,volatilityLimit:.35});
      const personal={...result,source:{assets:market.market.assets.map(a=>a.name),actualStartDate:market.market.actualStartDate,actualEndDate:market.market.actualEndDate,baseCurrency:market.market.baseCurrency,sampleDays:market.market.tradingDays},profile:{useQuestionnaire:true,questionnaireConsistency:riskProfile?.inconsistent?"待複核":"未標記衝突"}};
      setPersonalResult(personal);
      setActiveTab("portfolio");
      setQuickStatus(riskProfile?.inconsistent?"三項分析完成；但風險問卷有不一致，個人效用結果僅供情境參考。":"三項分析完成！結果已同步到第三頁。");
    }catch(error){setActiveTab("portfolio");setQuickStatus("快速測試未完成："+String(error?.message||error));}
    finally{setQuickRunning(false);}
  }
  // Single settings gateway: a changed research input invalidates prior personalized results.
  function updateResearchSettings(change) {
    const next = typeof change === "function" ? change(sharedSettings) : change;
    if (JSON.stringify(next) === JSON.stringify(sharedSettings)) return;
    setSharedSettings(next);
    setResearchComparison(null);
    setPersonalResult(null);
    setPersonalBacktest(null);
  }
  const sharedMaxWeightPct=sharedSettings.maxWeightPct;
  const setSharedMaxWeightPct=value=>updateResearchSettings(prev=>({...prev,maxWeightPct:value}));
  function updateSharedMaxWeightPct(value) {
    // 相同設定不應讓第三分頁的個人配置無故失效。
    if (value === sharedMaxWeightPct) return;
    setSharedMaxWeightPct(value);
    setPersonalResult(null);
    setPersonalBacktest(null);
  }
  const [suitability,setSuitability] = useState({lossTolerancePct:'',emergencyCash:'',monthlyEssentialExpenses:'',investmentHorizonYears:'',nearTermFundsNeeded:false});

  function applyCeScenario(ce) {
    if (!riskProfile) return;
    setRiskHistory(list=>[...list.slice(-9),riskProfile]);
    const rp=100-ce;
    setRiskProfile({...riskProfile,ce,riskPremium:rp,riskAttitude:rp>0?"風險趨避":rp<0?"風險愛好":"風險中立",manualCeOverride:true});
    setPersonalResult(null);setPersonalBacktest(null);
    setApiStatus("CE 情境已更新：請回第三分頁重新計算效用與配置，再執行回測");
  }
  function undoRiskRevision(){
    if(!riskHistory.length)return;
    setRiskProfile(riskHistory[riskHistory.length-1]);
    setRiskHistory(x=>x.slice(0,-1));
    setPersonalResult(null);setPersonalBacktest(null);
    setApiStatus("已還原前一次風險設定；舊配置與回測已失效");
  }
  async function handleRiskComplete(profile) {
    if (profile === null) {
      setRiskProfile(null);
      setRiskHistory([]);
      setPersonalResult(null);
      setPersonalBacktest(null);
      setApiStatus("");
      return;
    }

    setPersonalResult(null);
    setPersonalBacktest(null);
    setApiStatus("正在連接後端...");

    try {
      const response = await fetch("/api/assessment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: profile.answers })
      });

      const raw = await response.text();
      if (!raw.trim()) {
        throw new Error(`後端回傳空白內容（HTTP ${response.status}）`);
      }

      let result;
      try {
        result = JSON.parse(raw);
      } catch {
        throw new Error(`後端回傳格式錯誤（HTTP ${response.status}）`);
      }

      if (!response.ok || !result.success) {
        throw new Error(result.error || `後端計算失敗（HTTP ${response.status}）`);
      }

      setRiskHistory(previous=>riskProfile?[...previous.slice(-9),riskProfile]:previous);
      setRiskProfile({ ...profile, ...result.result, manualCeOverride:false });
      setApiStatus("問卷重新計算成功；個人最適配置及 Rolling 回測需要重新執行");
    } catch (error) {
      setApiStatus(`後端連線失敗：${error.message}`);
    }
  }

  // Keep cached tab state without display:none: Recharts needs a measurable container.
  const tabPaneStyle = (tab) => activeTab === tab
    ? { position: "relative", width: "100%", visibility: "visible" }
    : { position: "absolute", width: "100%", top: 0, left: 0, visibility: "hidden", pointerEvents: "none", zIndex: -1 };

  return (
    <div className="analysis-workspace">
      <nav className="analysis-tabs" aria-label="IRPA 分析功能">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={activeTab === tab.id ? "active" : ""}
            onClick={() => navigateTab(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",padding:"12px 16px",background:"#202633",border:"1px solid #475569",borderRadius:10,margin:"10px 0"}}>
        <button type="button" disabled={quickRunning} onClick={runQuickPortfolio} style={{background:quickRunning?"#52525b":"#2563eb",color:"#fff",border:0,borderRadius:8,padding:"12px 20px",fontWeight:700,cursor:quickRunning?"wait":"pointer"}}>{quickRunning?"正在快速測試…":"一鍵取得市場資料＋效率前緣＋個人效用配置"}</button>
        {quickStatus&&<span role="status" style={{fontSize:13,color:quickStatus.includes("未完成")?"#fca5a5":"#d1fae5"}}>{quickStatus}</span>}
      </div>
      <main className="analysis-content" style={{ position: "relative" }}>
        {activeTab !== "assessment" && activeTab !== "report" && <SharedResearchControls settings={sharedSettings} onChange={updateResearchSettings}/>}
        {/* 保留掛載，避免切換分頁時問卷進度重置。 */}
        <div style={tabPaneStyle("assessment")}>
          <RiskAssessment onComplete={handleRiskComplete} />
          <RiskProfileEditor profile={riskProfile} onReassess={handleRiskComplete} onOverrideCE={applyCeScenario} onUndo={undoRiskRevision} revisionCount={riskHistory.length} />
          {apiStatus && <p role="status">{apiStatus}</p>}
        </div>

        <div style={tabPaneStyle("market")}>
          <MarketDataWorkspace externalResult={marketDataResult} onResult={setMarketDataResult} sharedSettings={sharedSettings} onSharedSettingsChange={updateResearchSettings} />
          <p style={{padding:12,color:'#a3a3a3'}}>下方整合原第六分頁的報酬風險、相關矩陣、年化績效與月度季節性。與核心市場區共用股票代號、期間、幣別與後端行情來源；研究分析按鈕只重新執行，不會獨立向 Proxy 抓價。</p>
        </div>

        {/* 保留掛載：切換報告/回測後返回，不必重新下載 Yahoo 資料。 */}
        <div style={tabPaneStyle("portfolio")}>
          <MultiAssetPortfolio externalResult={portfolioResult} onResult={setPortfolioResult} sharedSettings={sharedSettings} onSharedSettingsChange={updateResearchSettings} />
          <PersonalUtilityPortfolio externalResult={personalResult} sharedMaxWeightPct={sharedMaxWeightPct} onSharedMaxWeightPctChange={updateSharedMaxWeightPct} riskProfile={riskProfile} marketResult={portfolioResult} onAnalysis={value=>{setPersonalResult(value);setPersonalBacktest(null);}} />
        </div>

        <div style={tabPaneStyle("backtest")}>
          {memoryMessage && <p role="status" style={{color:"#a6e3b9",padding:"8px 12px"}}>{memoryMessage}</p>}
          <BacktestWorkspace externalResult={personalBacktest} sharedSettings={sharedSettings} onSharedSettingsChange={updateResearchSettings} sharedMaxWeightPct={sharedMaxWeightPct} onSharedMaxWeightPctChange={updateSharedMaxWeightPct} personalResult={personalResult} onResult={handlePersonalBacktestResult} suitability={suitability} onSuitabilityChange={setSuitability}/>
        </div>

        {activeTab === "report" && (
          <section style={{background:'#15151b',color:'#e5e7eb',padding:18}}>
            <h2>個人化投資分析報告｜整合版</h2>
            {!riskProfile && <p>請先完成第一分頁問卷。</p>}
            {riskProfile && <div>
              <div style={{background:'#262626',padding:16,border:'1px solid #404040',borderRadius:12}}>
                <h3>一、風險偏好評估與校準</h3>
                <p>CE：{riskProfile.ce ?? '—'} 萬元；RP：{riskProfile.riskPremium ?? '—'} 萬元；{riskProfile.riskAttitude || '待評估'}</p>
                {riskProfile.inconsistent && <p style={{color:'#fbbf24'}}>問卷回答不一致，需複核，尚不能做個人適合度肯定結論。</p>}
                {personalResult && <p>局部風險係數 A：{personalResult.calibration.boundaryCase?'邊界無有限值':Number(personalResult.calibration.localRelativeA).toFixed(4)}；參考財富：{personalResult.calibration.referenceWealth} 萬元；模型為 CARA 情境校準。</p>}
              </div>
              {personalResult ? <div style={{background:'#262626',padding:16,border:'1px solid #404040',borderRadius:12,marginTop:14}}>
                <h3>二、靜態個人效用最適配置（樣本內估計）</h3>
                <p>風險資產：{(personalResult.optimal.exposure*100).toFixed(2)}%；現金：{(personalResult.optimal.cashWeight*100).toFixed(2)}%；歷史年化平均：{(personalResult.optimal.annualReturn*100).toFixed(2)}%；波動率：{(personalResult.optimal.volatility*100).toFixed(2)}%。</p>
                <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><tbody>
                  {personalResult.market.assetNames.map((name,i)=><tr key={name}><td style={{padding:8,borderBottom:'1px solid #404040'}}>{name}</td><td style={{padding:8,borderBottom:'1px solid #404040',textAlign:'right'}}>{(personalResult.optimal.weights[i]*100).toFixed(2)}%</td></tr>)}
                  <tr><td style={{padding:8}}>現金</td><td style={{textAlign:'right',padding:8}}>{(personalResult.optimal.cashWeight*100).toFixed(2)}%</td></tr>
                </tbody></table></div>
              </div> : <p>尚未計算第三分頁的個人效用組合。</p>}
              {personalBacktest?.data?.personal ? <div style={{background:'#262626',padding:16,border:'1px solid #404040',borderRadius:12,marginTop:14}}>
                <h3>三、個人效用 Rolling 樣本外回測</h3>
                <p>樣本外持有期間：{personalBacktest.data.personal.records[0]?.holdDate || '—'} ～ {personalBacktest.data.personal.records.at(-1)?.holdDate || '—'}；{personalBacktest.data.personal.meta.months} 個持有月份，權重逐月使用過去資料估計。</p>
                <p style={{fontSize:12,color:'#a3a3a3'}}>首次權重估計日：{personalBacktest.data.personal.records[0]?.estimateDate || '—'}；這是訓練視窗結束日，不是第一個樣本外持有月。</p>
                <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['模式','期末財富','CAGR','XIRR','月 MDD','日 MDD'].map(x=><th key={x} style={{padding:8}}>{x}</th>)}</tr></thead><tbody>
                  {['lump','dca'].map(mode=>{const s=personalBacktest.data.personal.strategies[mode].stats;const daily=personalBacktest.data.personal.daily?.strategies?.[mode];return <tr key={mode}>{[mode==='lump'?'單筆':'DCA',s.finalWealth.toLocaleString(undefined,{maximumFractionDigits:0}),Number.isFinite(s.cagr)?(s.cagr*100).toFixed(2)+'%':'—',Number.isFinite(s.investedAccountXIRR)?(s.investedAccountXIRR*100).toFixed(2)+'%':'—',(s.monthlyMDD*100).toFixed(2)+'%',daily?(daily.dailyMDD*100).toFixed(2)+'%':'未啟用'].map((v,i)=><td key={i} style={{padding:8,borderBottom:'1px solid #404040',textAlign:i?'right':'left'}}>{v}</td>)}</tr>})}
                </tbody></table></div>
              </div>:<p>尚未完成個人策略樣本外回測；前往第四分頁，勾選日頻 MDD 並執行。</p>}
              {(()=>{const dd=personalBacktest?.data?.personal?.daily?.strategies?.lump?.dailyMDD;const a=suitabilityAnalysis({...suitability,dailyMDD:dd});return <div style={{background:'#262626',padding:16,border:'1px solid #404040',borderRadius:12,marginTop:14}}>
                <h3>四、財務承受能力與可接受虧損</h3>
                <p>預備金可支應必要支出（選填）：{a.runway===null?'未提供':a.runway.toFixed(1)+' 個月'}；單筆投入日頻 MDD：{Number.isFinite(dd)?(dd*100).toFixed(2)+'%':'尚未計算'}；自填最大可接受虧損：{suitability.lossTolerancePct===''?'未提供':suitability.lossTolerancePct+'%'}。</p>
                <p>適合度警示狀態：<strong>{a.status}</strong></p>
                {a.issues.map(msg=><p key={msg} style={{color:'#fbbf24'}}>⚠ {msg}</p>)}
                {a.missing.length>0&&<p style={{color:'#a3a3a3'}}>未充分提供：{a.missing.join('、')}</p>}
                <p style={{color:'#a3a3a3',fontSize:12}}>{a.warning}</p>
              </div>})()}
              {/* 舊版單一 CARA 推薦保留程式但不顯示；正式選拔改由歷史記憶庫處理。 */}
              {false && <PortfolioRecommendation riskProfile={riskProfile} personalResult={personalResult} personalBacktest={personalBacktest} suitability={suitability} sharedSettings={sharedSettings} />}
              <PortfolioMemoryLibrary visible={true} personalBacktest={personalBacktest} personalResult={personalResult} sharedSettings={sharedSettings} suitability={suitability} />
              {/* 舊版策略競賽暫時隱藏，避免與股票／ETF 記憶庫排名混淆；保留程式以供恢復。 */}
              {false && <PortfolioTournament comparison={researchComparison} sharedSettings={sharedSettings} suitability={suitability} personalResult={personalResult} personalBacktest={personalBacktest} />}
              <p style={{color:'#a3a3a3',fontSize:12,marginTop:20}}>五、方法限制：CE→A 依賴二元賭局、CARA 及參考財富；樣本外測試固定個人風險係數，僅市場參數每月更新；樣本內靜態配置不可當成樣本外結論。跨市場交易日、匯率時點及交易成本尚未完整建模；歷史平均報酬不代表未來預期。報告供研究展示，不構成投資建議。</p>
            </div>}
          </section>
        )}
        {researchEnabled && (
          <div style={["market","portfolio","backtest"].includes(activeTab) ? { position: "relative", width: "100%", visibility: "visible" } : { position: "absolute", top: 0, left: 0, width: "100%", visibility: "hidden", pointerEvents: "none", zIndex: -1 }}>
            <Suspense fallback={<p style={{padding:16,color:"#a3a3a3"}}>載入進階研究工具中…</p>}>
              <AdvancedPortfolioResearch onComparisonData={setResearchComparison} key={JSON.stringify({symbols:sharedSettings.symbols,startDate:sharedSettings.startDate,endDate:sharedSettings.endDate,baseCurrency:sharedSettings.baseCurrency})} hostTab={activeTab} sharedSettings={sharedSettings} onSharedSettingsChange={updateResearchSettings} />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
}
