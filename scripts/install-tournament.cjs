/* IRPA narrowly scoped installation. Run from project root: node scripts/install-tournament.cjs */
const fs = require('fs');
const path = require('path');
const root=process.cwd();
const files={
  main:path.join(root,'src','components','AnalysisWorkspace.jsx'),
  adv:path.join(root,'src','components','AdvancedPortfolioResearch.jsx'),
  comp:path.join(root,'src','components','PortfolioTournament.jsx')
};
for(const [key,file] of Object.entries(files)){if(!fs.existsSync(file)){console.error('檔案不存在：',file);process.exit(1)}}
let main=fs.readFileSync(files.main,'utf8');
let adv=fs.readFileSync(files.adv,'utf8');
const requireOnce=(source,needle,label)=>{if(!source.includes(needle)) throw Error(`無法找到插入位置：${label}，未修改任何檔案。`)};
try {
  if(!main.includes('PortfolioTournament')){
    requireOnce(main,'import PortfolioRecommendation from "./PortfolioRecommendation";', '第五頁推薦元件 import');
    requireOnce(main,'const [personalBacktest,setPersonalBacktest] = useState(null);','主頁個人回測狀態');
    requireOnce(main,'setSharedSettings(next);','共用參數更新');
    requireOnce(main,'<PortfolioRecommendation riskProfile=', '原本的推薦區');
    requireOnce(main,'<AdvancedPortfolioResearch key=', '研究模組');
    main=main.replace('import PortfolioRecommendation from "./PortfolioRecommendation";', 'import PortfolioRecommendation from "./PortfolioRecommendation";\nimport PortfolioTournament from "./PortfolioTournament";');
    main=main.replace('const [personalBacktest,setPersonalBacktest] = useState(null);', 'const [personalBacktest,setPersonalBacktest] = useState(null);\n  const [researchComparison, setResearchComparison] = useState(null);');
    main=main.replace('setSharedSettings(next);','setSharedSettings(next);\n    setResearchComparison(null);');
    main=main.replace(/(<PortfolioRecommendation[^\n]*\/>)/, '$1\n              <PortfolioTournament comparison={researchComparison} sharedSettings={sharedSettings} suitability={suitability} personalResult={personalResult} personalBacktest={personalBacktest} />');
    main=main.replace('<AdvancedPortfolioResearch key=', '<AdvancedPortfolioResearch onComparisonData={setResearchComparison} key=');
  }
  if(!adv.includes('IRPA_TOURNAMENT_EXPORT_V1')){
    requireOnce(adv,'export default function AdvancedPortfolioResearch({ hostTab = "market", sharedSettings, onSharedSettingsChange })','研究模組參數');
    requireOnce(adv,'}, [derived, rolling, rf]);','Rolling 回測結果');
    adv=adv.replace('export default function AdvancedPortfolioResearch({ hostTab = "market", sharedSettings, onSharedSettingsChange })','export default function AdvancedPortfolioResearch({ hostTab = "market", sharedSettings, onSharedSettingsChange, onComparisonData })');
    const snippet=`\n  // IRPA_TOURNAMENT_EXPORT_V1: only comparable common-period OOS results.\n  useEffect(() => {\n    if (!rollBacktest?.stats?.length || !onComparisonData) return;\n    const names = { hrp: "Rolling HRP", maxsharpe: "Rolling Max Sharpe", gmv: "Rolling GMV", eq: "等權重 1/N" };\n    const months = Math.max(0, rollBacktest.nav.length - 1);\n    const settingsId = JSON.stringify([sharedSettings?.symbols, sharedSettings?.startDate, sharedSettings?.endDate, sharedSettings?.baseCurrency, Number(sharedSettings?.windowMonths), Number(sharedSettings?.riskFreePct)]);\n    onComparisonData({\n      settingsId, startDate: rollBacktest.nav[1]?.date || "—", endDate: rollBacktest.nav.at(-1)?.date || "—",\n      months, baseCurrency: sharedSettings?.baseCurrency || "TWD", windowMonths: rollWin,\n      strategies: rollBacktest.stats.map(s => ({\n        id: s.__id, name: names[s.__id] || s.Strategy, annualReturn: s["Ann.Return"],\n        annualVolatility: s["Ann.SD"], sharpe: s.Sharpe, mddPct: s["MDD(%)"], months\n      }))\n    });\n  }, [rollBacktest, onComparisonData, sharedSettings?.symbols, sharedSettings?.startDate, sharedSettings?.endDate, sharedSettings?.baseCurrency, sharedSettings?.windowMonths, sharedSettings?.riskFreePct, rollWin]);\n`;
    adv=adv.replace('}, [derived, rolling, rf]);','}, [derived, rolling, rf]);'+snippet);
  }
  // Write only after all markers verified.
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  for(const [name,content] of [['main',main],['adv',adv]]){
    const file=files[name], old=fs.readFileSync(file,'utf8');
    if(content!==old){fs.copyFileSync(file,`${file}.bak-tournament-${stamp}`);fs.writeFileSync(file,content,'utf8')}
  }
  console.log('完成：第五頁策略競賽已整合。請執行 npm.cmd run build');
}catch(e){console.error('安全停止：'+e.message);process.exit(1)}
