/** IRPA local only UI: starts the existing incremental sync script from a browser. */
const http=require('node:http');
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const path=require('node:path');
const PORT=4788,csrf=randomBytes(24).toString('hex');
let job={running:false,output:'尚未開始同步',exit:null};
function html(){return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>IRPA 本機行情同步</title><style>body{font:16px system-ui;background:#ede7e3;color:#16697a;margin:30px auto;max-width:680px;padding:0 16px}main{background:white;padding:24px;border-radius:15px}label{display:block;margin:12px 0}input{box-sizing:border-box;display:block;width:100%;padding:12px;margin-top:6px;border:1px solid #82c0cc;border-radius:8px}button{background:#16697a;color:white;padding:12px 22px;border:0;border-radius:8px;cursor:pointer}pre{white-space:pre-wrap;color:#303e43;background:#edf3f4;padding:14px;border-radius:8px;min-height:100px}small{color:#557783}</style><main><h2>IRPA｜本機行情同步</h2><p>利用你電腦已安裝的 yahoo-finance2 取得行情，經 IRPA API 寫入 PostgreSQL。請在舊本機 IRPA 專案中啟動。</p><label>股票代號（逗號分隔）<input id="symbols" value="AAPL,QQQ"></label><label>開始日期<input id="from" type="date" value="2020-01-01"></label><label>IRPA 研究金鑰（僅存於此表單，不儲存至檔案）<input id="token" type="password" autocomplete="off"></label><button id="go">檢查並增量同步</button> <small>每次操作都由你點擊發起，關閉電腦後無法自動同步</small><pre id="logs">準備就緒</pre></main><script>
const csrf=${JSON.stringify(csrf)};
async function poll(){try{const r=await fetch('/status');const j=await r.json();document.getElementById('logs').textContent=j.output+(j.running?'\\n同步中…':j.exit===null?'':'\\n結束代碼：'+j.exit)}catch{}};
document.getElementById('go').onclick=async()=>{const symbols=document.getElementById('symbols').value,from=document.getElementById('from').value,token=document.getElementById('token').value;document.getElementById('token').value='';const r=await fetch('/start',{method:'POST',headers:{'Content-Type':'application/json','X-IRPA-CSRF':csrf},body:JSON.stringify({symbols,from,token})});const j=await r.json();if(!r.ok)alert(j.error);poll()};setInterval(poll,1500);poll();</script></html>`;}
const server=http.createServer(async(req,res)=>{
 function reply(code,data,type='application/json'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self' 'unsafe-inline'; connect-src 'self'"});res.end(type==='application/json'?JSON.stringify(data):data)}
 if(req.headers.host!==`127.0.0.1:${PORT}`&&req.headers.host!==`localhost:${PORT}`)return reply(403,{error:'本機限定'});
 if(req.url==='/'&&req.method==='GET')return reply(200,html(),'text/html; charset=utf-8');
 if(req.url==='/status'&&req.method==='GET')return reply(200,{...job});
 if(req.url==='/start'&&req.method==='POST'){
  if(req.headers.origin&&!['http://127.0.0.1:4788','http://localhost:4788'].includes(req.headers.origin))return reply(403,{error:'來源不允許'});
  if(req.headers['x-irpa-csrf']!==csrf)return reply(403,{error:'防跨站驗證失敗'});
  if(job.running)return reply(409,{error:'上一項同步還在執行'});
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)return reply(413,{error:'輸入過長'});}
  let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:'格式錯誤'})}
  const symbols=String(b.symbols||'').toUpperCase().replace(/\s/g,''),from=String(b.from||''),token=String(b.token||'');
  if(!/^[A-Z0-9.^=_-]{1,24}(,[A-Z0-9.^=_-]{1,24}){0,19}$/.test(symbols)||!/^(20\d\d)-\d\d-\d\d$/.test(from)||!token||token.length>512)return reply(400,{error:'請檢查股票代號、開始日期與金鑰'});
  job={running:true,output:'開始同步 '+symbols+'\n',exit:null};
  const child=spawn(process.execPath,[path.join(__dirname,'sync-incremental.cjs'),'--symbols',symbols,'--from',from],{cwd:path.resolve(__dirname,'..'),env:{...process.env,IRPA_ACCESS_TOKEN:token},windowsHide:true});
  const append=data=>{job.output=(job.output+String(data).replaceAll(token,'[REDACTED]')).slice(-20000)};
  child.stdout.on('data',append);child.stderr.on('data',append);child.on('error',e=>{append('\n'+e.message);job.running=false;job.exit=1});child.on('close',code=>{job.running=false;job.exit=code});
  return reply(202,{ok:true});
 }
 return reply(404,{error:'Not found'});
});
if(require.main===module)server.listen(PORT,'127.0.0.1',()=>console.log(`IRPA 本機同步介面：http://127.0.0.1:${PORT}`));
module.exports={server};
