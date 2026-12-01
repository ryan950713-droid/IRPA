const fs=require('fs'),path=require('path');
const cwd=process.cwd();
const root=path.resolve(__dirname,'..');
const paths={
 common:'src/components/SharedResearchControls.jsx',
 parent:'src/components/AnalysisWorkspace.jsx',
 advanced:'src/components/AdvancedPortfolioResearch.jsx',
 backtest:'src/components/BacktestWorkspace.jsx',
 portfolio:'src/components/MultiAssetPortfolio.jsx',
 recommendation:'src/components/PortfolioTournament.jsx'
};
const candidate=Object.fromEntries(Object.entries(paths).map(([k,v])=>[k,path.join(cwd,v)]));
const required=['parent','common','advanced'];
for(const k of required)if(!fs.existsSync(candidate[k]))throw Error(`找不到 ${paths[k]}，請在 IRPA 專案根目錄執行；尚未修改任何檔案。`);
let changes={};
const original=Object.fromEntries(Object.keys(candidate).filter(k=>fs.existsSync(candidate[k])).map(k=>[k,fs.readFileSync(candidate[k],'utf8')]));
function replaceExact(name,find,repl){const s=changes[name]??original[name];if(s.includes(repl))return;if(!s.includes(find))throw Error(`${paths[name]} 找不到預期舊版片段，為避免蓋掉新版本已停止。`);changes[name]=s.replace(find,repl);}
function addImport(name,line){const s=changes[name]??original[name];if(!s.includes(line))changes[name]=`${line}\n${s}`;}
// Default weights are no longer hard-coded, so adding/removing assets derives equal weights.
replaceExact('parent','weights:{"2317.TW":"40","2330.TW":"30","0050.TW":"30"}','weights:{}');
// Whole shared-input component is regenerated and used by all five tabs; edit only if marker matches known prior version.
if(!original.common.includes('export const normalizeSymbols'))throw Error('SharedResearchControls.jsx 版本不同，停止，以免覆寫使用者修改。');
changes.common=fs.readFileSync(path.join(root,'src/SharedResearchControls.jsx'),'utf8');
// DCA/manual simulation must use the same effective shared manual weights, not zeros when blank.
addImport('advanced','import {weightsAsFractions} from "../lib/manualWeights.mjs";');
replaceExact('advanced','const dcaWeightsStr = (symbolsStr.split(/[,，\\s]+/).filter(Boolean)).map(sym=>String((Number(sharedSettings?.weights?.[sym]||0)/100))).join(", ");','const dcaWeightsStr = weightsAsFractions(symbolsStr, sharedSettings?.weights).fractions.map(String).join(", ");');
// Without an existing model/overrides, all four other tabs already consume shared symbols; now manual DCA consumes shared effective weights.
if(original.recommendation){
  const tournamentSource=fs.readFileSync(path.join(root,'src/components/PortfolioTournament.jsx'),'utf8');
  // Do not overwrite a customized tournament; only replace known prior version.
  if(original.recommendation.includes('const fallbackWeights = useMemo(() => defaultEqualWeights('))changes.recommendation=tournamentSource;
  else if(!original.recommendation.includes('resolveManualWeights'))console.log('SKIP: 第五頁版本不同，避免覆蓋自訂內容');
}
const libsrc=path.join(root,'src/lib/manualWeights.mjs');
const libdst=path.join(cwd,'src/lib/manualWeights.mjs');
const planned=[...Object.entries(changes).map(([k,v])=>[candidate[k],v]),[libdst,fs.readFileSync(libsrc,'utf8')]];
// Validate stage: no writes until all anchors verified.
const backup=path.join(cwd,`irpa-equal-weight-backup-${new Date().toISOString().replace(/[:.]/g,'-')}`);fs.mkdirSync(backup,{recursive:true});
for(const [dst,contents] of planned){if(fs.existsSync(dst)){const b=path.join(backup,path.relative(cwd,dst));fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(dst,b);}fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,contents,'utf8');console.log('UPDATED',path.relative(cwd,dst));}
console.log('備份位置:',backup);console.log('第五頁若使用舊版等權顯示，請一併更新第五頁排序模組；模型最佳化權重不會被改動。');
