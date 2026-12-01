// Safe, idempotent installation. Patches only the known BacktestWorkspace callback.
const fs=require('fs');const path=require('path');
const dir=process.cwd(), target=path.join(dir,'src/components/AnalysisWorkspace.jsx');
if(!fs.existsSync(target)){console.error('找不到 src/components/AnalysisWorkspace.jsx');process.exit(1)}
let s=fs.readFileSync(target,'utf8');
const importLine='import { recordPortfolioBacktest } from "../lib/portfolioMemory.mjs";';
// AnalysisWorkspace sits inside src/components, hence ../lib.
const existingCallback=/onResult=\{setPersonalBacktest\}/;
if(!existingCallback.test(s)){
 if(s.includes('recordPortfolioBacktest') && s.includes('handlePersonalBacktestResult')) {console.log('已安裝回測立即保存功能。');process.exit(0)}
 console.error('此專案 onResult 回呼與預期不同；未修改，請提供 AnalysisWorkspace.jsx 以便安全整合。');process.exit(2)
}
if(!s.includes('PortfolioMemoryLibrary')){console.error('尚未安裝第五頁記憶庫；先安裝原版記憶庫後再執行。');process.exit(2)}
if(!s.includes('function AnalysisWorkspace()') && !s.includes('export default function AnalysisWorkspace()')){console.error('找不到預期元件入口，未修改。');process.exit(2)}
if(!s.includes(importLine))s=importLine+'\n'+s;
const anchor='  const [personalBacktest,setPersonalBacktest] = useState(null);';
if(!s.includes(anchor)){console.error('找不到個人回測狀態，未修改。');process.exit(2)}
const handler=`\n  function handlePersonalBacktestResult(result) {\n    setPersonalBacktest(result);\n    const saved = recordPortfolioBacktest(result, sharedSettings, personalResult, suitability);\n    if (!saved.saved) console.warn('[IRPA] 投資組合未保存：', saved.reason);\n    else console.info('[IRPA] 投資組合記憶庫：', saved.duplicated ? '相同測試已有紀錄' : '已寫入本機', saved.count);\n  }\n`;
s=s.replace(anchor,anchor+handler).replace(existingCallback,'onResult={handlePersonalBacktestResult}');
const backup=target+'.bak-memory-capture-'+new Date().toISOString().replace(/[:.]/g,'-');
fs.copyFileSync(target,backup);fs.writeFileSync(target,s,'utf8');console.log('已修正回測成功即寫入記憶庫。原檔備份：'+backup);
