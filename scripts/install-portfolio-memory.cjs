// Run in IRPA project root: node scripts/install-portfolio-memory.cjs
const fs=require('fs');const path=require('path');
const file=path.join(process.cwd(),'src','components','AnalysisWorkspace.jsx');
if(!fs.existsSync(file)){console.error('找不到 AnalysisWorkspace.jsx，未修改。');process.exit(1)}
let source=fs.readFileSync(file,'utf8');
if(source.includes('PortfolioMemoryLibrary')){console.log('已安裝，無需重複操作。');process.exit(0)}
const importAnchor='import SharedResearchControls from "./SharedResearchControls";';
const closeAnchor='      </main>';
if(!source.includes(importAnchor)||!source.includes(closeAnchor)||!source.includes('personalBacktest')||!source.includes('sharedSettings')||!source.includes('suitability')){console.error('原始碼版本不同，為安全起見停止修改。');process.exit(1)}
source=source.replace(importAnchor,importAnchor+'\nimport PortfolioMemoryLibrary from "./PortfolioMemoryLibrary";');
source=source.replace(closeAnchor, '        <PortfolioMemoryLibrary visible={activeTab === "report"} personalBacktest={personalBacktest} personalResult={personalResult} sharedSettings={sharedSettings} suitability={suitability} />\n'+closeAnchor);
const backup=file+'.bak-before-portfolio-memory-'+new Date().toISOString().replace(/[:.]/g,'-');fs.copyFileSync(file,backup);fs.writeFileSync(file,source,'utf8');console.log('已新增投資組合紀錄庫；原檔備份：'+backup);
