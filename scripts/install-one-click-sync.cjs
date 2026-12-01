const fs=require('fs'), path=require('path');
const root=process.cwd();
const specs=[
 ['MarketDataWorkspace.jsx','MarketDataWorkspace','setResult(externalResult);','const [error,setError]=useState', 'externalResult'],
 ['MultiAssetPortfolio.jsx','MultiAssetPortfolio','setResult(externalResult);','const [error, setError] = useState','externalResult'],
 ['PersonalUtilityPortfolio.jsx','PersonalUtilityPortfolio','setCalculated(externalResult);','const [error,setError]=useState','externalResult'],
 ['BacktestWorkspace.jsx','BacktestWorkspace','setResult(externalResult); setLastRequest(v=>({...v,maxWeight:Number(sharedMaxWeightPct)/100}));','const data = lastRequest?', 'externalResult'],
];
function patchFile(spec){
 const [fname,component,statement,anchor]=spec;const file=path.join(root,'src','components',fname);
 if(!fs.existsSync(file))throw Error('找不到 '+file);
 let s=fs.readFileSync(file,'utf8');
 if(s.includes('// IRPA_ONE_CLICK_EXTERNAL_SYNC'))return '已安裝：'+fname;
 const signature=new RegExp(`export default function ${component}\\(([^)]*)\\)`);
 if(!signature.test(s))throw Error('元件簽名不符：'+fname);
 let changed=s.replace(signature,(full,props)=>`export default function ${component}(${props.includes('externalResult')?props:props.replace(/^\s*\{/,'{ externalResult,')})`);
 if(changed===s)throw Error('無法插入 externalResult：'+fname);
 s=changed;
 if(!/\buseEffect\b/.test(s.slice(0,s.indexOf('export default function')))){
  s=s.replace(/import\s*\{\s*([^}]+)\s*\}\s*from\s*['"]react['"]/, (full,list)=>`import { ${list.trim()}, useEffect } from 'react'`);
 }
 if(!/import\s*\{[^}]*useEffect[^}]*\}\s*from\s*['"]react['"]/.test(s))throw Error('找不到 React useEffect import：'+fname);
 let inject='\n  // IRPA_ONE_CLICK_EXTERNAL_SYNC\n  useEffect(()=>{ if(externalResult){ '+statement+' } },[externalResult]);\n';
 if(component==='BacktestWorkspace'){
  const hit=s.indexOf('  const data = lastRequest?');
  if(hit<0)throw Error('回測元件資料顯示錨點不符，停止修改');
  s=s.slice(0,hit)+inject+s.slice(hit);
 }else{
  const start=s.indexOf('export default function '+component);
  const line=s.indexOf('\n',s.indexOf(anchor,start));
  if(line<0)throw Error('無法定位狀態宣告 '+fname);
  s=s.slice(0,line)+inject+s.slice(line);
 }
 fs.copyFileSync(file,file+'.before-one-click.bak');
 fs.writeFileSync(file,s,'utf8');
 return '已同步：'+fname;
}
// Validate all source anchors first on independent memory copies by applying patch to temp? 
// Backup each touched module; if an error occurs, restore every file changed in this invocation.
const done=[];
try{
 for(const spec of specs){const file=path.join(root,'src','components',spec[0]);const hasMarker=fs.existsSync(file)&&fs.readFileSync(file,'utf8').includes('// IRPA_ONE_CLICK_EXTERNAL_SYNC');console.log(patchFile(spec));if(!hasMarker)done.push(file);}
 console.log('四個核心元件已接入一鍵分析結果。執行 npm.cmd run build 檢查。');
}catch(e){for(const file of done){fs.copyFileSync(file+'.before-one-click.bak',file)}console.error('安裝中止，已還原本次修改：',e.message);process.exitCode=1}
