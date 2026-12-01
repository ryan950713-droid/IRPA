/**
 * IRPA local-to-Render price bridge.
 * Run from the ORIGINAL local IRPA project (with yahoo-finance2 already installed).
 * Read-only Yahoo download; authenticated write to Render's existing market import API.
 * No database credentials or token persisted to disk.
 */
const DEFAULT_SERVER = 'https://irpa-studio.onrender.com';
const MS_DAY = 86400000;
function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw Error(`無效參數：${argv[i]}`);
    const k = argv[i].slice(2), v = argv[++i];
    if (!v || v.startsWith('--')) throw Error(`缺少 --${k} 的值`);
    if (!['symbols', 'from', 'to', 'server', 'force'].includes(k)) throw Error(`未知參數 --${k}`);
    options[k] = v;
  }
  return options;
}
function validateDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw Error('請使用 YYYY-MM-DD 日期格式');
  const d = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date) throw Error('無效日期：' + date);
  return d;
}
function normalizeQuotes(quotes, from, to) {
  const byDate = new Map(); let usedUnadjusted = 0;
  for (const q of quotes || []) {
    const date = q?.date instanceof Date ? q.date : new Date(q?.date);
    if (!Number.isFinite(date.getTime())) continue;
    const day = date.toISOString().slice(0,10);
    if (day < from || day > to) continue;
    const hasAdjusted = Number.isFinite(q.adjclose) && q.adjclose > 0;
    const price = hasAdjusted ? q.adjclose : q.close;
    if (!Number.isFinite(price) || price <= 0) continue;
    if (!hasAdjusted) usedUnadjusted++;
    byDate.set(day, {date:day, price:Number(price), volume:Number.isFinite(q.volume) && q.volume >= 0 ? q.volume : 0});
  }
  return {rows:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)), usedUnadjusted};
}
async function getJSON(url, options) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(45000)});
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { throw Error(`${response.status}: API 未回傳 JSON，請確認 Render 已部署匯入功能`); }
  if (!response.ok) throw Error(`${response.status}: ${data.error || data.message || 'API 請求失敗'}`);
  return data;
}
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = process.env.IRPA_ACCESS_TOKEN;
  if (!token) throw Error('請先設定此 PowerShell 工作階段的 IRPA_ACCESS_TOKEN');
  const server = (args.server || DEFAULT_SERVER).replace(/\/$/,'');
  if (!/^https:\/\/[^/]+$/.test(server) && !/^http:\/\/localhost(?::\d+)?$/.test(server)) throw Error('server 必須是 HTTPS 網址或 localhost');
  const from = args.from, to = args.to;
  const start = validateDate(from), end = validateDate(to);
  if (start >= end || end.getTime() > Date.now()) throw Error('起迄日期無效，結束日期不可在未來');
  const symbols = [...new Set((args.symbols || '').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length || symbols.length > 20 || symbols.some(s=> !/^[A-Z0-9.^=_-]{1,24}$/.test(s))) throw Error('請用 --symbols AAPL,QQQ；每次最多 20 檔');
  const YahooFinance = require('yahoo-finance2').default;
  const yahoo = new YahooFinance();
  const headers = {Authorization:`Bearer ${token}`};
  let successes = 0;
  console.log(`上傳目的地：${server}；期間：${from} 至 ${to}；標的：${symbols.join(', ')}`);
  for (const ticker of symbols) {
    try {
      const query = new URLSearchParams({ticker,from,to});
      const status = await getJSON(`${server}/api/market/cache-status?${query}`,{headers});
      if (status.cache?.exists && args.force !== 'yes') {
        console.log(`[略過] ${ticker} 已有 ${status.cache.rows} 筆資料；需要覆寫請加 --force yes`);
        successes++; continue;
      }
      console.log(`[本機下載] ${ticker} …`);
      const lastExclusive = new Date(end.getTime()+MS_DAY);
      const chart = await yahoo.chart(ticker,{period1:start,period2:lastExclusive,interval:'1d'});
      const {rows,usedUnadjusted} = normalizeQuotes(chart?.quotes,from,to);
      if (rows.length < 61) throw Error(`只有 ${rows.length} 筆有效交易日（建議至少 61 筆）`);
      if (usedUnadjusted) console.warn(`[注意] ${ticker} 有 ${usedUnadjusted} 筆未取得 adjclose，使用 close 代替；需人工確認是否符合含股利報酬的研究需求`);
      const imported = await getJSON(`${server}/api/market/import`,{
        method:'POST', headers:{...headers,'Content-Type':'application/json'},
        body:JSON.stringify({ticker,from,to,rows})
      });
      console.log(`[成功] ${ticker} ${imported.imported.rows} 筆；${imported.imported.firstDate} ～ ${imported.imported.lastDate}`);
      successes++;
    } catch(err) {
      console.error(`[失敗] ${ticker}：${err.message}`);
      if (/401|403|404|409/.test(err.message)) console.error('請確認研究金鑰、Render 已部署行情匯入 API，以及 PostgreSQL 已連線。');
    }
  }
  console.log(`完成 ${successes}/${symbols.length} 檔。這只表示行情匯入，不代表績效或回測已驗證。`);
  if (successes !== symbols.length) process.exitCode = 2;
}
if (require.main === module) main().catch(e=>{ console.error('無法同步：'+e.message); process.exitCode=1; });
module.exports = {parseArgs, validateDate, normalizeQuotes};
