import {weightsAsFractions} from "../lib/manualWeights.mjs";
import React, { useMemo, useState, useEffect } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  Area,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  ZAxis,
  Brush,
  ReferenceLine,
  ComposedChart,
} from "recharts";

/**
 * =========================
 * 設定
 * =========================
 */
//const CORS_PROXY = "https://corsproxy.io/?";

// V09: Gemini 改由 Cloudflare Worker 代打，金鑰存在 Worker Secret（GEMINI_API_KEY），前端不放 Key
// 部署 gemini-worker.js 後把網址填在這裡；留空則顯示示意回覆
const GEMINI_PROXY = "https://gemini-proxy.hclee-finance.workers.dev/";

// 顏色盤
const PALETTE = [
  "#60a5fa",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#a78bfa",
  "#38bdf8",
  "#ea580c",
  "#0f766e",
  "#be123c",
  "#1d4ed8",
];

/**
 * =========================
 * 工具函數
 * =========================
 */
const fmt2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : "-");
const fmt3 = (x) => (Number.isFinite(x) ? x.toFixed(3) : "-");
const fmt4 = (x) => (Number.isFinite(x) ? x.toFixed(4) : "-");

// ✅ 千分位整數格式 xxx,xxx,xxx（支援 number / numeric string）
const fmtInt = (x) => {
  const n = Number(x);
  return Number.isFinite(n)
    ? n.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : "-";
};

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function applyBrush(data, brush) {
  if (!data || !data.length) return [];
  const n = data.length;
  const s0 = Number.isFinite(brush?.startIndex) ? brush.startIndex : 0;
  const e0 = Number.isFinite(brush?.endIndex) ? brush.endIndex : n - 1;
  const s = clamp(Math.min(s0, e0), 0, n - 1);
  const e = clamp(Math.max(s0, e0), 0, n - 1);
  return data.slice(s, e + 1);
}

function toISODate(tsSec, gmtOffsetSec = 0) {
  // V07: 以交易所當地時間換算日期（Yahoo meta.gmtoffset），避免澳洲/紐西蘭等市場日期差一天
  return new Date((tsSec + gmtOffsetSec) * 1000).toISOString().slice(0, 10);
}
// V07: 使用者本機日期 YYYY-MM-DD（原本用 UTC，台灣早上 8 點前會變成昨天）
function localISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
// V07: 某月最後一天 YYYY-MM-DD（ym = "YYYY-MM"）
function monthLastDay(ym) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(last).padStart(2, "0")}`;
}
// V07: 策略最大回撤（DCA / Lump Sum 共用）
// points: [{ wealth, invested, cash }]，cash = 該時點剛投入、尚未承受價格波動的資金。
// 回撤 = 自損益高點以來的損益變化 ÷ 在場資金（高點時資產 + 高點後新投入資金 − 當期剛投入資金）。
// 單筆投入時等同一般最大回撤；定期定額不會被新投入的資金掩蓋。
function strategyMaxDrawdown(points) {
  const pts = points.filter(
    (p) => Number.isFinite(p.wealth) && Number.isFinite(p.invested)
  );
  if (!pts.length) return 0;
  let peak = pts[0];
  let mdd = 0; // negative
  for (const p of pts) {
    const profit = p.wealth - p.invested;
    const peakProfit = peak.wealth - peak.invested;
    if (profit > peakProfit) {
      peak = p;
      continue;
    }
    const atRisk = peak.wealth + (p.invested - peak.invested) - (p.cash || 0);
    if (atRisk <= 0) continue;
    const dd = (profit - peakProfit) / atRisk;
    if (dd < mdd) mdd = dd;
  }
  return mdd;
}
// V07: 由價格序列計算最大回撤（日資料用）
function maxDrawdownFromPrices(prices) {
  let peak = -Infinity;
  let mdd = 0; // negative
  for (const p of prices) {
    if (!Number.isFinite(p) || p <= 0) continue;
    if (p > peak) peak = p;
    const dd = p / peak - 1;
    if (dd < mdd) mdd = dd;
  }
  return mdd;
}
// V08: XIRR（依實際日期的現金流求年化內部報酬率，二分法）
// flows: [{ date: "YYYY-MM-DD", amt }]，投入為負、期末資產為正
// 公式（每筆投入用 IRR 複利滾到期末 = 期末資產）：
//   Σ C_k × (1 + IRR)^(T − t_k) = W
//   C_k = 第 k 筆投入金額，t_k = 投入時點（年），T = 期末時點（年），W = 期末資產
// 程式實作時兩邊同除 (1 + IRR)^T，改成求 Σ amt ÷ (1 + r)^t = 0（投入為負、期末資產為正），解出的 IRR 相同。
// 二分法：左邊 < 期末資產 → IRR 猜太低，往上找；左邊 > 期末資產 → IRR 猜太高，往下找。
function xirr(flows) {
  const fs = flows.filter((f) => Number.isFinite(f.amt) && f.amt !== 0);
  if (fs.length < 2) return NaN;
  const t0 = Date.parse(fs[0].date);
  const ts = fs.map((f) => (Date.parse(f.date) - t0) / (365.25 * 86400000));
  const npv = (r) =>
    fs.reduce((acc, f, i) => acc + f.amt / Math.pow(1 + r, ts[i]), 0);
  let lo = -0.9999;
  let hi = 100;
  let fLo = npv(lo);
  if (!(fLo * npv(hi) < 0)) return NaN;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (fLo * fm <= 0) hi = mid;
    else {
      lo = mid;
      fLo = fm;
    }
  }
  return (lo + hi) / 2;
}
// V08: 策略績效指標（DCA / Lump Sum 共用）
// rets = 時間加權月報酬（已扣除當期新投入資金，不會把投入的錢當成獲利），
//        波動、Sharpe、Sortino、勝率、套牢期間都以它計算
//
// 年化報酬率 (DCA: IRR / LS: CAGR)：用 XIRR 依實際日期的現金流計算
//   左邊 = 每筆投入 × 複利滾到期末，右邊 = 期末資產；年數 = 天數 ÷ 365.25
//
//   定期定額 (IRR)：每月底投入 C 元，共 N 筆
//     C × (1 + IRR)^(T − t_0) + C × (1 + IRR)^(T − t_1) + … + C × (1 + IRR)^(T − t_(N−1)) = W
//     t_k = 第 k 筆投入距第一筆的年數，T = 期末距第一筆的年數（最後一筆投入在期末，複利 0 年）
//     IRR = 投入的錢實際一年平均賺幾 %，會受投入時點影響
//
//   單筆投入 (CAGR)：期初投入本金 P，只有一筆
//     P × (1 + CAGR)^T = W
//     ⇒ CAGR = (W ÷ P)^(1 / T) − 1
//     是上式只有一筆投入時的特例，所以單筆投入的 IRR 就是 CAGR
//
//   例：價格 100 → 50 → 100，每年投 100 元，期末 4 股 × 100 = 400
//     定期定額：100(1 + r)^2 + 100(1 + r) + 100 = 400 ⇒ r ≈ 30.3%
//     單筆投入：300(1 + r)^2 = 300 ⇒ r = 0%
// flows = XIRR 現金流；mdd = strategyMaxDrawdown 的結果（negative）
// curDD = 用日資料算的目前距前高跌幅（見 dailyCurrentDrawdown），沒有日資料時改用月底資料
function strategyMetrics({ rets, flows, wealth, invested, mdd, rf, curDD }) {
  const r = rets.filter(Number.isFinite);
  const annReturn = xirr(flows);

  const annRet = mean(r) * 12;
  const vol = stdev(r) * Math.sqrt(12);
  const sharpe = vol > 1e-9 ? (annRet - rf) / vol : NaN;
  // 下行偏差：只計入低於月無風險利率的部分（分母用全部月份數）
  const downDev = r.length
    ? Math.sqrt(mean(r.map((x) => Math.min(0, x - rf / 12) ** 2)) * 12)
    : NaN;
  const sortino = downDev > 1e-9 ? (annRet - rf) / downDev : NaN;
  const calmar = mdd < 0 ? annReturn / -mdd : NaN;

  // 套牢期間：以時間加權淨值計算，未回到前高的月份連續計數（含期末尚未回復）
  // 最大連續跌幅：連續下跌月份的累積跌幅，取最嚴重的一段
  let idx = 1;
  let peak = 1;
  let under = 0;
  let maxUnder = 0;
  let run = 1;
  let worstRun = 1;
  for (const x of r) {
    run = x < 0 ? run * (1 + x) : 1;
    if (run < worstRun) worstRun = run;
    idx *= 1 + x;
    if (idx >= peak) {
      peak = idx;
      under = 0;
    } else {
      under++;
      if (under > maxUnder) maxUnder = under;
    }
  }

  return {
    Invested: invested,
    Wealth: wealth,
    Profit: wealth - invested,
    ROI: invested > 0 ? (wealth / invested - 1) * 100 : NaN,
    AnnRet: annReturn * 100,
    Vol: vol * 100,
    Sharpe: sharpe,
    Sortino: sortino,
    MDD: -mdd * 100,
    Calmar: calmar,
    DDMonths: r.length ? maxUnder : NaN,
    LossStreak: r.length ? (1 - worstRun) * 100 : NaN,
    CurDD: Number.isFinite(curDD)
      ? curDD * 100
      : r.length
      ? (1 - idx / peak) * 100
      : NaN,
    WinRate: r.length ? (r.filter((x) => x > 0).length / r.length) * 100 : NaN,
    Best: r.length ? Math.max(...r) * 100 : NaN,
    Worst: r.length ? Math.min(...r) * 100 : NaN,
  };
}
// V08: 用日資料計算「目前距前高跌幅」（只看月底資料會漏掉月中的高點）
// 兩個月底之間持股不變，所以日淨值 = 上個月底淨值 × 持股當天市值 ÷ 持股在上個月底的市值
// meDates[k] = 第 k 個月底，snaps[k] = 該月底投入、再平衡後的持股，idx[k] = 該月底的時間加權淨值
function dailyCurrentDrawdown(dailyDates, dailyPx, meDates, snaps, idx) {
  if (!meDates.length) return NaN;
  const value = (sh, px) => sh.reduce((acc, x, j) => acc + x * px[j], 0);
  const pxAt = new Map(dailyDates.map((d, i) => [d, dailyPx[i]]));
  let k = 0;
  let peak = idx[0];
  let cur = idx[0];
  for (let i = 0; i < dailyDates.length; i++) {
    const d = dailyDates[i];
    if (d <= meDates[0]) continue;
    if (d > meDates[meDates.length - 1]) break;
    while (k + 1 < meDates.length && meDates[k + 1] < d) k++;
    const px = dailyPx[i];
    const basePx = pxAt.get(meDates[k]);
    if (!basePx || px.some((p) => p == null || p <= 0)) continue;
    const base = value(snaps[k], basePx);
    if (!(base > 0)) continue;
    cur = (idx[k] * value(snaps[k], px)) / base;
    if (cur > peak) peak = cur;
  }
  return peak > 0 ? 1 - cur / peak : NaN;
}
// V08: 把月底模擬展開成日資料點，給 strategyMaxDrawdown 用
// 月底當天用投入後的資產（cash = 當期投入）；月中用上個月底的持股 × 當天價格
// 沒有日資料時只回傳月底點，結果等同 V07
function dailyStrategyPoints(dailyDates, dailyPx, series, snaps, key, cash) {
  const meDates = series.map((x) => x.date);
  const meSet = new Set(meDates);
  const value = (sh, px) => sh.reduce((acc, x, j) => acc + x * px[j], 0);
  const meToPt = (x) => ({
    wealth: x[key],
    invested: x["Total Invested"],
    cash,
  });
  const pts = [meToPt(series[0])];
  let k = 0;
  for (let i = 0; i < dailyDates.length; i++) {
    const d = dailyDates[i];
    if (d <= meDates[0] || d > meDates[meDates.length - 1]) continue;
    while (k + 1 < meDates.length && meDates[k + 1] < d) k++;
    if (meSet.has(d)) {
      pts.push(meToPt(series[k + 1]));
      continue;
    }
    const px = dailyPx[i];
    if (px.some((p) => p == null || p <= 0)) continue;
    pts.push({
      wealth: value(snaps[k], px),
      invested: series[k]["Total Invested"],
      cash: 0,
    });
  }
  // 完全沒有日資料點時，退回只用月底資料
  return pts.length > 1 ? pts : series.map(meToPt);
}
// V08: 再平衡月份判斷（date = 月底交易日 YYYY-MM-DD）
function isRebalanceMonth(date, mode) {
  const m = date.slice(5, 7);
  if (mode === "monthly") return true;
  if (mode === "quarterly") return ["03", "06", "09", "12"].includes(m);
  if (mode === "annual") return m === "12";
  return false;
}
function safeNum(x) {
  const v = Number(x);
  return Number.isFinite(v) ? v : null;
}
function mean(arr) {
  const v = arr.filter(Number.isFinite);
  if (!v.length) return NaN;
  return v.reduce((a, b) => a + b, 0) / v.length;
}
function stdev(arr) {
  const v = arr.filter(Number.isFinite);
  if (v.length < 2) return NaN;
  const m = mean(v);
  const s2 = v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1);
  return Math.sqrt(s2);
}
function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
function matVec(A, x) {
  const n = A.length;
  const y = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += A[i][j] * x[j];
    y[i] = s;
  }
  return y;
}
function quadForm(A, x) {
  // x' A x
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < x.length; j++) s += x[i] * A[i][j] * x[j];
  }
  return s;
}

function covarianceMatrix(X) {
  // X: rows=time, cols=assets
  const T = X.length;
  const n = X[0]?.length ?? 0;
  const mu = Array.from({ length: n }, (_, j) => mean(X.map((r) => r[j])));
  const cov = Array.from({ length: n }, () => Array(n).fill(NaN));

  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let num = 0,
        cnt = 0;
      for (let t = 0; t < T; t++) {
        const xi = X[t][i];
        const xj = X[t][j];
        if (!Number.isFinite(xi) || !Number.isFinite(xj)) continue;
        num += (xi - mu[i]) * (xj - mu[j]);
        cnt++;
      }
      const c = cnt > 1 ? num / (cnt - 1) : NaN;
      cov[i][j] = c;
      cov[j][i] = c;
    }
  }
  return cov;
}

function correlationMatrix(X) {
  const cov = covarianceMatrix(X);
  const n = cov.length;
  const sd = Array.from({ length: n }, (_, i) => Math.sqrt(cov[i][i]));
  const cor = Array.from({ length: n }, () => Array(n).fill(NaN));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const denom = sd[i] * sd[j];
      cor[i][j] = denom > 0 ? cov[i][j] / denom : i === j ? 1 : NaN;
    }
  }
  return cor;
}

function maxDrawdownFromReturns(returns) {
  // returns: simple returns
  let wealth = 1;
  let peak = 1;
  let mdd = 0; // negative
  for (const r of returns) {
    if (!Number.isFinite(r)) continue;
    wealth *= 1 + r;
    if (wealth > peak) peak = wealth;
    const dd = wealth / peak - 1;
    if (dd < mdd) mdd = dd;
  }
  return mdd; // negative number
}

function parseWeights(str, n) {
  // V07: 空欄位不再被當成 0；任何一格不是數字或為負數都視為無效
  const parts = str.split(",").map((x) => x.trim());
  if (parts.some((x) => x === "")) return null;
  const w = parts.map(Number);
  if (w.some((x) => !Number.isFinite(x) || x < 0)) return null;
  if (w.length !== n) return null;
  const s = w.reduce((a, b) => a + b, 0);
  if (s <= 0) return null;
  return w.map((x) => x / s);
}

function alignSeriesByBaseDates(baseDates, seriesBySym) {
  // forward-fill like na.locf
  const out = {};
  for (const [sym, arr] of Object.entries(seriesBySym)) {
    const map = new Map(arr.map((d) => [d.date, d.price]));
    let last = null;
    out[sym] = baseDates.map((date) => {
      const v = map.get(date);
      if (v != null && Number.isFinite(v)) last = v;
      return { date, price: last };
    });
  }
  return out;
}

function monthEndPoints(dailyPoints, dataEndISO) {
  // V07: dataEndISO = 資料實際涵蓋到的日期（min(查詢結束日, 今天)）。
  // 若最後一個月在該日期時尚未結束，該月只是部分月份，不當成月底點。
  if (!dailyPoints || !Array.isArray(dailyPoints)) return [];
  const byMonth = new Map(); // YYYY-MM -> last point
  for (const p of dailyPoints) {
    if (p.price == null) continue;
    const ym = p.date.slice(0, 7);
    const cur = byMonth.get(ym);
    if (!cur || cur.date < p.date) byMonth.set(ym, p);
  }
  const pts = Array.from(byMonth.values()).sort((a, b) =>
    a.date < b.date ? -1 : 1
  );
  if (dataEndISO && pts.length) {
    const lastYM = pts[pts.length - 1].date.slice(0, 7);
    if (monthLastDay(lastYM) > dataEndISO) pts.pop();
  }
  return pts;
}

function pctReturnsFromPrices(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1].price;
    const p1 = points[i].price;
    if (p0 == null || p1 == null || p0 <= 0) continue;
    out.push({ date: points[i].date, ret: p1 / p0 - 1 });
  }
  return out;
}

/**
 * =========================
 * HRP (single-linkage clustering + recursive bisection)
 * =========================
 */
function distFromCor(c) {
  return Number.isFinite(c) ? Math.sqrt((1 - c) / 2) : 1;
}
function buildSingleLinkageTree(distMat) {
  const n = distMat.length;
  let clusters = Array.from({ length: n }, (_, i) => ({
    leaves: [i],
    left: null,
    right: null,
    dist: 0,
    id: `L${i}`,
  }));

  function clusterDist(a, b) {
    let best = Infinity;
    for (const i of a.leaves) {
      for (const j of b.leaves) best = Math.min(best, distMat[i][j]);
    }
    return best;
  }

  while (clusters.length > 1) {
    let bestI = 0,
      bestJ = 1,
      bestD = clusterDist(clusters[0], clusters[1]);

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = clusterDist(clusters[i], clusters[j]);
        if (d < bestD) {
          bestD = d;
          bestI = i;
          bestJ = j;
        }
      }
    }

    const a = clusters[bestI];
    const b = clusters[bestJ];
    const merged = {
      leaves: [...a.leaves, ...b.leaves],
      left: a,
      right: b,
      dist: bestD,
      id: `N${clusters.length}_${bestI}_${bestJ}`,
    };

    const next = clusters.filter((_, idx) => idx !== bestI && idx !== bestJ);
    next.push(merged);
    clusters = next;
  }
  return clusters[0];
}
function leafOrder(node) {
  if (!node.left && !node.right) return node.leaves.slice();
  return [...leafOrder(node.left), ...leafOrder(node.right)];
}
function clusterVariance(cov, clusterIdx) {
  if (clusterIdx.length === 1) return cov[clusterIdx[0]][clusterIdx[0]];
  // V07: 變異數為 0（價格不動）時避免 1/0 造成 NaN
  const iv = clusterIdx.map((i) => 1 / Math.max(cov[i][i], 1e-12));
  const s = iv.reduce((a, b) => a + b, 0);
  const w = iv.map((x) => x / s);

  let v = 0;
  for (let a = 0; a < clusterIdx.length; a++) {
    for (let b = 0; b < clusterIdx.length; b++) {
      v += w[a] * cov[clusterIdx[a]][clusterIdx[b]] * w[b];
    }
  }
  return v;
}
function hrpWeightsFromReturns(returnsMat) {
  const cov = covarianceMatrix(returnsMat);
  const cor = correlationMatrix(returnsMat);
  const n = cor.length;

  const distMat = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => distFromCor(cor[i][j]))
  );

  const tree = buildSingleLinkageTree(distMat);
  const order = leafOrder(tree);

  let w = Array(n).fill(1);
  let clusters = [order.slice()];
  while (clusters.length) {
    const c = clusters.shift();
    if (!c || c.length <= 1) continue;

    const mid = Math.floor(c.length / 2);
    const left = c.slice(0, mid);
    const right = c.slice(mid);

    const vL = clusterVariance(cov, left);
    const vR = clusterVariance(cov, right);

    const alpha = vL + vR > 0 ? 1 - vL / (vL + vR) : 0.5;

    for (const i of left) w[i] *= alpha;
    for (const i of right) w[i] *= 1 - alpha;

    clusters.push(left, right);
  }

  const s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map((x) => x / s) : w.map(() => 1 / n);
}

/**
 * =========================
 * NEW: Simplex projection + Power Iteration (Optimization)
 * =========================
 */
function projSimplex(v) {
  const n = v.length;
  const u = [...v].sort((a, b) => b - a);
  let csum = 0;
  const cssv = [];
  for (let i = 0; i < n; i++) {
    csum += u[i];
    cssv.push(csum);
  }
  let rho = -1;
  for (let i = 0; i < n; i++) {
    const t = u[i] + (1 - cssv[i]) / (i + 1);
    if (t > 0) rho = i;
  }
  if (rho === -1) return Array(n).fill(1 / n);

  const theta = (cssv[rho] - 1) / (rho + 1);
  const w = v.map((x) => Math.max(x - theta, 0));
  const s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map((x) => x / s) : Array(n).fill(1 / n);
}

function spectralNormPower(A, iters = 60) {
  const n = A.length;
  let x = new Array(n).fill(1);
  let norm = Math.sqrt(x.reduce((a, b) => a + b * b, 0));
  x = x.map((v) => v / (norm || 1));

  for (let k = 0; k < iters; k++) {
    const y = matVec(A, x);
    const ny = Math.sqrt(y.reduce((a, b) => a + b * b, 0));
    if (ny === 0) return 0;
    x = y.map((v) => v / ny);
  }
  const Ax = matVec(A, x);
  return dot(x, Ax); // Rayleigh quotient
}

/**
 * =========================
 * 給定報酬 -> 最小風險（penalty + PGD）
 * min 0.5 w'Σw + 0.5*rho*(mu'w - rTarget)^2
 * s.t. w in simplex (w>=0, sum=1)
 * =========================
 */
function portMinVarGivenReturn(
  Sigma,
  mu,
  rTarget,
  { rho = 800, ridge = 1e-8, maxit = 5000, tol = 1e-10, w0 = null } = {}
) {
  const n = Sigma.length;

  // sym + ridge
  const S = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => 0.5 * (Sigma[i][j] + Sigma[j][i]))
  );
  for (let i = 0; i < n; i++) S[i][i] += ridge;

  let w = w0 && w0.length === n ? projSimplex(w0) : Array(n).fill(1 / n);

  const Ls = spectralNormPower(S, 60);
  const muNorm2 = mu.reduce((a, b) => a + b * b, 0);
  const L = Math.max(Ls + rho * muNorm2, 1e-12);
  const alpha = 1 / L;

  let fPrev = Infinity;

  for (let k = 0; k < maxit; k++) {
    const Sw = matVec(S, w);
    const rNow = dot(mu, w);
    const gap = rNow - rTarget;

    // grad = Σw + rho*(mu'w - rTarget)*mu
    const g = Sw.map((v, i) => v + rho * gap * mu[i]);

    const wNew = projSimplex(w.map((wi, i) => wi - alpha * g[i]));

    // objective (penalized)
    const SwNew = matVec(S, wNew);
    const quad = dot(wNew, SwNew);
    const rNew = dot(mu, wNew);
    const fNew = 0.5 * quad + 0.5 * rho * (rNew - rTarget) ** 2;

    if (Math.abs(fPrev - fNew) < tol) {
      w = wNew;
      break;
    }
    w = wNew;
    fPrev = fNew;
  }

  return w;
}

/**
 * =========================
 * V09: 滾動式權重（Rolling window）
 * =========================
 */
// 加速投影梯度法（FISTA）解 min 0.5 x'Sx，x 限制在 proj 的可行集合內
function minQuadProjected(S, proj, x0, { maxit = 20000, tol = 1e-12 } = {}) {
  const L = Math.max(spectralNormPower(S, 60), 1e-12);
  let x = proj(x0);
  let y = x.slice();
  let tk = 1;
  for (let k = 0; k < maxit; k++) {
    const g = matVec(S, y);
    const xNew = proj(y.map((v, i) => v - g[i] / L));
    const tNew = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2;
    y = xNew.map((v, i) => v + ((tk - 1) / tNew) * (v - x[i]));
    const diff = Math.max(...xNew.map((v, i) => Math.abs(v - x[i])));
    x = xNew;
    tk = tNew;
    if (diff < tol) break;
  }
  return x;
}

// 投影到 { y >= 0, e'y = 1 }：y_i = max(v_i + λ e_i, 0)，λ 用二分法求
function projExcessPlane(v, e) {
  const g = (lam) =>
    v.reduce((s, vi, i) => s + e[i] * Math.max(vi + lam * e[i], 0), 0);
  let lo = -1,
    hi = 1;
  while (g(lo) > 1) lo *= 2;
  while (g(hi) < 1) hi *= 2;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (g(mid) < 1) lo = mid;
    else hi = mid;
  }
  return v.map((vi, i) => Math.max(vi + hi * e[i], 0));
}

// 一段報酬 → GMV 與最大 Sharpe（不可放空、權重和 = 1）
// 最大 Sharpe 用標準轉換：min y'Σy s.t. (μ−rf)'y = 1, y >= 0，再 w = y / Σy
// （全樣本分頁是 90 點效率前緣取 Sharpe 最高點，滾動要算幾百次，改用這個精確又快的解法）
// 所有資產年化報酬都 <= rf 時沒有切點，回傳 maxsharpe = null
function windowOptWeights(rMat, rf) {
  const n = rMat[0]?.length ?? 0;
  const muA = Array.from(
    { length: n },
    (_, j) => mean(rMat.map((row) => row[j])) * 12
  );
  const SigmaA = covarianceMatrix(rMat).map((row) => row.map((v) => v * 12));
  if (!muA.every(Number.isFinite) || !SigmaA.flat().every(Number.isFinite))
    return null;
  const Sm = SigmaA.map((row, i) =>
    row.map((v, j) => 0.5 * (v + SigmaA[j][i]) + (i === j ? 1e-8 : 0))
  );
  const eq = Array(n).fill(1 / n);

  const gmv = minQuadProjected(Sm, projSimplex, eq);

  const ex = muA.map((m) => m - rf);
  let maxsharpe = null;
  if (ex.some((x) => x > 0)) {
    const y = minQuadProjected(Sm, (v) => projExcessPlane(v, ex), eq);
    const s = y.reduce((a, b) => a + b, 0);
    if (s > 0) maxsharpe = y.map((v) => v / s);
  }
  return { gmv, maxsharpe };
}

// 第 t 個月底的權重只用第 t-win+1 ~ t 個月的報酬（不含未來），持有到下個月：
// 例 win=60：用第 1~60 個月報酬估的權重給第 61 個月用
// 回傳 [{ date: 估計的月底, hrp, maxsharpe, gmv, fallback }]
function rollingWeights(rDates, rMat, win, rf) {
  const out = [];
  const n = rMat[0]?.length ?? 0;
  win = Math.floor(win);
  if (!n || !(win >= 3)) return out;
  const eq = Array(n).fill(1 / n);
  let prev = null;
  for (let t = win - 1; t < rMat.length; t++) {
    const sub = rMat.slice(t - win + 1, t + 1);
    const o = windowOptWeights(sub, rf);
    // 算不出來時沿用上個月權重（第一個月用等權），並標記 fallback
    const gmv = o ? o.gmv : prev ? prev.gmv : eq;
    const maxsharpe = o?.maxsharpe || (prev ? prev.maxsharpe : gmv);
    out.push({
      date: rDates[t],
      hrp: hrpWeightsFromReturns(sub),
      gmv,
      maxsharpe,
      fallback: !o || !o.maxsharpe,
    });
    prev = out[out.length - 1];
  }
  return out;
}

/**
 * =========================
 * Seasonality Table
 * =========================
 */
// mtd = { date, ret } | null：未完成月份的 Month-to-Date 報酬，只顯示、不計入月平均
function buildCalendarTable(monthlyReturns, dailyReturns, nY, mtd) {
  // Relative N-year filter is anchored on the requested sample end, not today's date.
  const lastObservedDate = monthlyReturns.at(-1)?.date || mtd?.date;
  const cutoff = lastObservedDate ? new Date(lastObservedDate + "T12:00:00") : new Date();
  if (nY < 9999) cutoff.setFullYear(cutoff.getFullYear() - nY);
  const cutoffISO = nY >= 9999 ? "0000-01-01" : cutoff.toISOString().slice(0, 10);

  const mSub = monthlyReturns.filter((x) => x.date >= cutoffISO);
  const dSub = dailyReturns.filter((x) => x.date >= cutoffISO);

  const yearSet = new Set(mSub.map((x) => x.date.slice(0, 4)));
  if (mtd && mtd.date >= cutoffISO) yearSet.add(mtd.date.slice(0, 4));
  const years = Array.from(yearSet).sort();
  const months = [
    "01",
    "02",
    "03",
    "04",
    "05",
    "06",
    "07",
    "08",
    "09",
    "10",
    "11",
    "12",
  ];

  const table = {};
  years.forEach((y) => (table[y] = {}));

  for (const x of mSub) {
    const y = x.date.slice(0, 4);
    const m = x.date.slice(5, 7);
    if (!table[y]) table[y] = {};
    table[y][m] = x.ret * 100;
  }

  for (const y of years) {
    const rY = dSub.filter((x) => x.date.startsWith(y)).map((x) => x.ret);
    const mdd = maxDrawdownFromReturns(rY); // negative
    table[y]["MDD"] = -mdd * 100;
  }

  // ===== 先算每月平均（原本就有） =====
  const avg = {};
  for (const m of months) {
    const vals = years.map((y) => table[y][m]).filter(Number.isFinite);
    avg[m] = vals.length ? mean(vals) : 0;
  }
  const mddVals = years.map((y) => table[y]["MDD"]).filter(Number.isFinite);
  avg["MDD"] = mddVals.length ? mean(mddVals) : 0;

  // ===== V07: 未完成月份放 MTD（在月平均算完之後才放，不影響 Avg） =====
  let mtdKey = null;
  if (mtd && mtd.date >= cutoffISO && Number.isFinite(mtd.ret)) {
    const y = mtd.date.slice(0, 4);
    const m = mtd.date.slice(5, 7);
    table[y][m] = mtd.ret * 100;
    mtdKey = { year: y, month: m, date: mtd.date };
  }

  // ===== 缺失月份保留 null（顯示「—」），不再補 0 =====
  for (const y of years) {
    for (const m of months)
      if (!Number.isFinite(table[y][m])) table[y][m] = null;
    if (!Number.isFinite(table[y]["MDD"])) table[y]["MDD"] = 0;
  }

  // =========================
  // 每年總報酬欄位改名為 Ann，並用 幾何總報酬（Geometric）
  // 只連乘有值的月份（含 MTD），當年度即為 YTD
  // =========================
  for (const y of years) {
    let growth = 1;
    for (const m of months) {
      const rPct = table[y][m];
      if (Number.isFinite(rPct)) growth *= 1 + rPct / 100;
    }
    table[y]["ANN"] = (growth - 1) * 100;
  }
  const annVals = years.map((y) => table[y]["ANN"]).filter(Number.isFinite);
  avg["ANN"] = annVals.length ? mean(annVals) : 0;

  return { years, months, table, avg, mtd: mtdKey };
}

// Dark, high-contrast heatmaps. Positive: teal; negative: burgundy.
function cellBg(val) {
  if (!Number.isFinite(val)) return "#25252d";
  const t = clamp(Math.abs(val) / 10, 0, 1);
  if (val >= 0) return `rgb(${Math.round(22+5*t)}, ${Math.round(51+54*t)}, ${Math.round(54+39*t)})`;
  return `rgb(${Math.round(58+65*t)}, ${Math.round(29+12*t)}, ${Math.round(43+15*t)})`;
}
function corBg(c) {
  if (!Number.isFinite(c)) return "#25252d";
  const v = clamp(c, -1, 1), t=Math.abs(v);
  if (v >= 0) return `rgb(${Math.round(30-8*t)}, ${Math.round(40+62*t)}, ${Math.round(54+35*t)})`;
  return `rgb(${Math.round(40+88*t)}, ${Math.round(39-9*t)}, ${Math.round(57+3*t)})`;
}

/**
 * =========================
 * UI Components
 * =========================
 */
function Tabs({ active, onChange }) {
  const tabs = [
    ["risk", "Risk profile"],
    ["cor", "Correlation"],
    ["hrp", "Static HRP Portfolio"],
    ["opt", "Static Portfolio Optimization"],
    ["roll", "Rolling Weights"],
    ["dca", "Investment Simulation"],
    ["ann", "Annualized Table"],
    ["sea", "Return Seasonalities"],
  ];
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        borderBottom: "1px solid #404040",
        paddingBottom: 10,
      }}
    >
      {tabs.map(([k, label]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          style={{
            border: "1px solid #404040",
            background: active === k ? "#1e3a5f" : "#242428",
            color: "#e5e7eb",
            borderRadius: 999,
            padding: "8px 12px",
            cursor: "pointer",
            fontWeight: 900,
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// V08: 投資模擬績效表的列（指標 key, 顯示名稱, 格式）
const DCA_METRICS = [
  ["Invested", "Total Invested 總投入", fmtInt],
  ["Wealth", "Wealth 期末資產", fmtInt],
  ["Profit", "Profit 損益", fmtInt],
  ["ROI", "ROI 累積報酬(%)", fmt2],
  ["AnnRet", "年化報酬率 (DCA: IRR / LS: CAGR)(%)", fmt2],
  ["Vol", "Ann.Vol 年化波動(%)", fmt2],
  ["Sharpe", "Sharpe", fmt3],
  ["Sortino", "Sortino", fmt3],
  ["MDD", "MDD 最大回撤(%)", fmt2],
  ["Calmar", "Calmar", fmt3],
  ["DDMonths", "最長套牢期間(月)", fmtInt],
  ["LossStreak", "最大連續跌幅(%)", fmt2],
  ["CurDD", "目前距前高跌幅(%)", fmt2],
  ["WinRate", "月勝率(%)", fmt2],
  ["Best", "最佳月份(%)", fmt2],
  ["Worst", "最差月份(%)", fmt2],
];

function DataTable({
  title,
  columns, // [{key,label,align,fmt?}]
  rows,
  pageSizeDefault = 10,
  searchPlaceholder = "Search...",
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizeDefault);
  const [sortKey, setSortKey] = useState(columns?.[0]?.key ?? "");
  const [sortDir, setSortDir] = useState("desc"); // desc/asc

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!qq) return rows;
    return rows.filter((r) =>
      columns.some((c) => {
        const v = r[c.key];
        return String(v ?? "")
          .toLowerCase()
          .includes(qq);
      })
    );
  }, [q, rows, columns]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    const out = [...filtered].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      const na = Number(va);
      const nb = Number(vb);
      const aNum = Number.isFinite(na);
      const bNum = Number.isFinite(nb);
      if (aNum && bNum) return dir * (na - nb);
      return dir * String(va ?? "").localeCompare(String(vb ?? ""));
    });
    return out;
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageClamped = clamp(page, 1, totalPages);

  const pageRows = useMemo(() => {
    const start = (pageClamped - 1) * pageSize;
    const end = start + pageSize;
    return sorted.slice(start, end);
  }, [sorted, pageClamped, pageSize]);

  function clickSort(k) {
    if (k === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else {
      setSortKey(k);
      setSortDir("desc");
    }
  }

  return (
    <div
      style={{
        border: "1px solid #404040",
        borderRadius: 12,
        overflow: "hidden",
        background: "#202027",
        color: "#e5e7eb",
      }}
    >
      <div
        style={{
          padding: 10,
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          alignItems: "center",
          background: "#242428",
        }}
      >
        <div style={{ fontWeight: 950 }}>{title}</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            style={{ padding: 6, borderRadius: 10, background: "#242428", color: "#e5e7eb", border: "1px solid #52525b" }}
          >
            {[5, 10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} rows
              </option>
            ))}
          </select>
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            style={{
              padding: 8,
              borderRadius: 10,
              border: "1px solid #52525b",
              width: 220,
              background: "#242428",
              color: "#e5e7eb",
            }}
          />
        </div>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table
          style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, background: "#202027", color: "#e5e7eb" }}
        >
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  onClick={() => clickSort(c.key)}
                  style={{
                    padding: 10,
                    borderBottom: "1px solid #404040",
                    textAlign: c.align ?? "right",
                    cursor: "pointer",
                    userSelect: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  {c.label}{" "}
                  <span style={{ opacity: sortKey === c.key ? 1 : 0.3 }}>
                    {sortKey === c.key ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r, idx) => (
              <tr key={r.__id ?? idx}>
                {columns.map((c) => {
                  const v = r[c.key];
                  const txt = c.fmt ? c.fmt(v, r) : String(v ?? "-");
                  return (
                    <td
                      key={c.key}
                      style={{
                        padding: 10,
                        borderBottom: "1px solid #404040",
                        textAlign: c.align ?? "right",
                        fontWeight: c.bold ? 900 : 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {txt}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!pageRows.length && (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{
                    padding: 14,
                    textAlign: "center",
                    color: "#a3a3a3",
                  }}
                >
                  No rows
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div
        style={{
          padding: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "#242428",
        }}
      >
        <div style={{ fontSize: 12, color: "#a3a3a3" }}>
          Showing {sorted.length ? (pageClamped - 1) * pageSize + 1 : 0} -{" "}
          {Math.min(pageClamped * pageSize, sorted.length)} of {sorted.length}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={() => setPage(1)}
            disabled={pageClamped === 1}
            style={{ padding: "6px 10px", borderRadius: 10 }}
          >
            {"<<"}
          </button>
          <button
            onClick={() => setPage(pageClamped - 1)}
            disabled={pageClamped === 1}
            style={{ padding: "6px 10px", borderRadius: 10 }}
          >
            {"<"}
          </button>
          <div style={{ fontWeight: 800 }}>
            {pageClamped} / {totalPages}
          </div>
          <button
            onClick={() => setPage(pageClamped + 1)}
            disabled={pageClamped === totalPages}
            style={{ padding: "6px 10px", borderRadius: 10 }}
          >
            {">"}
          </button>
          <button
            onClick={() => setPage(totalPages)}
            disabled={pageClamped === totalPages}
            style={{ padding: "6px 10px", borderRadius: 10 }}
          >
            {">>"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * =========================
 * App
 * =========================
 */
export default function AdvancedPortfolioResearch({ hostTab = "market", sharedSettings, onSharedSettingsChange, onComparisonData }) {
  // Inputs
  // 五分頁整合：同一個研究元件持續掛載，不會因切換主分頁而遺失行情與模型設定。
  const [sectionByHost, setSectionByHost] = useState({market:"risk",portfolio:"hrp",backtest:"roll"});
  const sections = {
    market: [["risk","報酬與風險"],["cor","相關係數"],["ann","年化績效表"],["sea","月度季節性"]],
    portfolio: [["hrp","HRP 風險平價"],["opt","效率前緣與最佳 Sharpe"]],
    backtest: [["roll","Rolling 權重"],["dca","投資模擬 DCA / Lump Sum"]]
  };
  const entries = sections[hostTab] || [];
  const active = entries.some(([k]) => k === sectionByHost[hostTab])
    ? sectionByHost[hostTab] : (entries[0]?.[0] || "risk");
  const setActive = key => setSectionByHost(prev => ({...prev,[hostTab]:key}));
  const symbolsStr = sharedSettings?.symbols || "";
  const setSymbolsStr = value => onSharedSettingsChange?.(prev=>({...prev,symbols:value}));
  const start = sharedSettings?.startDate || "";
  const end = sharedSettings?.endDate || "";
  const setStart = value => onSharedSettingsChange?.(prev=>({...prev,startDate:value}));
  const setEnd = value => onSharedSettingsChange?.(prev=>({...prev,endDate:value}));
  const rf = Number(sharedSettings?.riskFreePct || 0)/100;
  const setRf = value => onSharedSettingsChange?.(prev=>({...prev,riskFreePct:String(Number(value)*100)}));

  const [dcaAmount, setDcaAmount] = useState(1000);
  const dcaWeightsStr = weightsAsFractions(symbolsStr, sharedSettings?.weights).fractions.map(String).join(", ");
  const setDcaWeightsStr = value => {const names=symbolsStr.split(/[,，\s]+/).filter(Boolean);const vals=value.split(/[,，\s]+/).filter(Boolean);onSharedSettingsChange?.(prev=>({...prev,weights:{...prev.weights,...Object.fromEntries(names.map((n,i)=>[n,String((Number(vals[i])||0)*100)]))}}));};
  const [dcaRebal, setDcaRebal] = useState("none"); // V08: none / annual / quarterly / monthly
  // V09: DCA 權重來源：manual / full_hrp / full_maxsharpe / full_gmv / roll_hrp / roll_maxsharpe / roll_gmv
  const [dcaWeightSrc, setDcaWeightSrc] = useState("manual");
  const rollWin = Number(sharedSettings?.windowMonths ?? 12); // Shared rolling training window
  const [rollMethod, setRollMethod] = useState("hrp"); // V09: Rolling Weights 分頁顯示的方法

  const [nY, setNY] = useState("all"); // Default: entire selected sample; optional N-year filter
  const [promptText, setPromptText] = useState("");

  // State
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [dailyBySym, setDailyBySym] = useState(null); // aligned daily {SYM: [{date, price}]}
  const [dataEndISO, setDataEndISO] = useState(""); // V07: 抓資料當下的 min(結束日, 今天)，用來判斷未完成月份

  // Any change to market-defining inputs invalidates displayed research data.
  // Keeping stale curves after switching symbols/date/currency would be misleading.
  useEffect(() => {
    setDailyBySym(null);
    setStatusMsg("研究設定已變更，請重新取得共用行情。舊圖表已清除。");
  }, [symbolsStr, start, end, sharedSettings?.baseCurrency]);

  const [seasonSymbol, setSeasonSymbol] = useState("");
  const [aiOut, setAiOut] = useState("分析計算後，AI 會在此提供建議...");
  const [aiLoading, setAiLoading] = useState(false);

  // ✅只給 Risk / DCA 兩張圖用的放大（Brush）
  const [riskBrush, setRiskBrush] = useState({ startIndex: 0, endIndex: 0 });
  const [dcaBrush, setDcaBrush] = useState({ startIndex: 0, endIndex: 0 });

  // ✅Annualized Table 最下面 Price Performance 圖的放大（Brush）
  const [annBrush, setAnnBrush] = useState({ startIndex: 0, endIndex: 0 });

  const symbols = useMemo(
    () =>
      symbolsStr
        .split(/[,，\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    [symbolsStr]
  );

  async function fetchData() {
    if (!symbols.length) {
      setStatusMsg("請輸入股票代碼");
      return;
    }
    setLoading(true);
    setStatusMsg("正在向 IRPA 後端取得共用市場資料...");
    setDailyBySym(null);
    setAiOut("分析計算後，AI 會在此提供建議...");

    try {
      const response = await fetch("/api/research/market/daily", {
        method:"POST", headers:{"Content-Type":"application/json"},cache:"no-store",
        body:JSON.stringify({symbols,startDate:start,endDate:end,baseCurrency:sharedSettings?.baseCurrency||"TWD"})
      });
      const json = await response.json();
      if(!response.ok || !json.success)throw Error(json.error || `IRPA 市場資料 API HTTP ${response.status}`);
      const aligned = json.dailyBySym;
      if(!symbols.every(sym => aligned?.[sym]?.length))throw Error("後端缺少共同日資料");

      const today = localISODate();
      setDataEndISO(end < today ? end : today);
      setDailyBySym(aligned);
      setSeasonSymbol(symbols[0] || "");
      setStatusMsg(`共用後端行情已載入：${json.meta.days} 日／${json.meta.baseCurrency}；不使用獨立 Proxy。`);
    } catch (e) {
      console.error(e);
      setStatusMsg(`錯誤: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }

  /**
   * ========= Derived: month-end prices + monthly returns =========
   */
  const derived = useMemo(() => {
    if (!dailyBySym) return null;

    // ✅ 修改修正: 過濾出「目前有數據」的 symbols，避免輸入時因為 key 不存在而報錯
    const validSymbols = symbols.filter((s) => dailyBySym[s]);
    if (!validSymbols.length) return null;

    // month-end prices per symbol
    const monthEndBySym = {};
    for (const sym of validSymbols)
      monthEndBySym[sym] = monthEndPoints(dailyBySym[sym], dataEndISO);

    // align month-end by first symbol month-end dates (使用 validSymbols[0])
    const baseME = monthEndBySym[validSymbols[0]];
    // 防呆：如果 baseME 算出空值（例如數據異常），直接回傳 null
    if (!baseME || !baseME.length) return null;

    const meDates = baseME.map((d) => d.date);
    const alignedME = alignSeriesByBaseDates(meDates, monthEndBySym);

    // matrix of month-end prices
    const mePricesMat = meDates.map((date, t) =>
      validSymbols.map((sym) => alignedME[sym][t].price)
    );

    // monthly returns series per symbol
    const mRetBySym = {};
    for (const sym of validSymbols) {
      mRetBySym[sym] = pctReturnsFromPrices(alignedME[sym]);
    }

    // align monthly returns by first symbol dates
    const baseR = mRetBySym[validSymbols[0]];
    const rDates = baseR.map((x) => x.date);

    const alignedR = {};
    for (const sym of validSymbols) {
      const map = new Map(mRetBySym[sym].map((x) => [x.date, x.ret]));
      alignedR[sym] = rDates.map((d) => map.get(d) ?? NaN);
    }
    const rMatAll = rDates.map((d, t) =>
      validSymbols.map((sym) => alignedR[sym][t])
    );

    // V07: 只保留「所有資產都有報酬」的月份，平均數、共變異數、相關係數、HRP、最佳化
    // 都用同一段共同樣本（避免各資產歷史長短不同時 Σ 不是半正定）
    const keepIdx = rMatAll
      .map((row, t) => (row.every(Number.isFinite) ? t : -1))
      .filter((t) => t >= 0);
    const rDatesC = keepIdx.map((t) => rDates[t]);
    const rMat = keepIdx.map((t) => rMatAll[t]);

    // 共同樣本期間：第一筆報酬的「前一個月底」到最後一筆報酬的月底（日資料 MDD 用）
    const firstIdx = rDatesC.length ? meDates.indexOf(rDatesC[0]) : -1;
    const sampleStart = firstIdx > 0 ? meDates[firstIdx - 1] : rDatesC[0];
    const sampleEnd = rDatesC[rDatesC.length - 1];

    return {
      monthEndBySym,
      meDates,
      mePricesMat,
      rDates: rDatesC,
      rMat,
      validSymbols,
      sampleStart,
      sampleEnd,
    };
  }, [dailyBySym, symbols, dataEndISO]);

  // ✅ Helper: 確保圖表渲染時使用合法的 Symbols，避免崩潰
  const displaySymbols = derived ? derived.validSymbols : [];

  /**
   * ========= Risk profile plot + stats table =========
   */
  const riskPlotData = useMemo(() => {
    if (!derived) return null;
    const { rDates, rMat, validSymbols } = derived;
    return rDates.map((date, i) => {
      const row = { date };
      validSymbols.forEach((sym, j) => (row[sym] = rMat[i][j]));
      return row;
    });
  }, [derived]);

  // ✅Risk：初始化 Brush 範圍
  useEffect(() => {
    if (riskPlotData && riskPlotData.length) {
      setRiskBrush({ startIndex: 0, endIndex: riskPlotData.length - 1 });
    }
  }, [riskPlotData?.length]);

  // ✅Risk：依 Brush 切片後的資料
  const riskPlotDataZoom = useMemo(
    () => applyBrush(riskPlotData, riskBrush),
    [riskPlotData, riskBrush]
  );

  const statsTable = useMemo(() => {
    if (!derived) return null;
    const { rMat, validSymbols } = derived;

    const scale = 12;
    return validSymbols.map((sym, j) => {
      const r = rMat.map((row) => row[j]).filter(Number.isFinite);
      const m = mean(r);
      const sd = stdev(r);
      const annRet = Number.isFinite(m) ? m * scale : NaN;
      const annSd = Number.isFinite(sd) ? sd * Math.sqrt(scale) : NaN;
      const sharpe =
        Number.isFinite(annRet) && Number.isFinite(annSd) && annSd > 0
          ? (annRet - rf) / annSd
          : NaN;
      // V07: MDD 改用共同樣本期間內的日資料計算（月資料會低估），與季節性表口徑一致
      const daily = (dailyBySym?.[sym] || [])
        .filter(
          (d) =>
            d.price != null &&
            d.date >= derived.sampleStart &&
            d.date <= derived.sampleEnd
        )
        .map((d) => d.price);
      const mdd = daily.length
        ? maxDrawdownFromPrices(daily)
        : maxDrawdownFromReturns(r); // negative
      return {
        __id: sym,
        Symbol: sym,
        "Ann.Return": annRet,
        "Ann.SD": annSd,
        Sharpe: sharpe,
        "MDD(%)": -mdd * 100,
      };
    });
  }, [derived, rf, dailyBySym]);

  /**
   * ========= Correlation =========
   */
  const corMat = useMemo(() => {
    if (!derived) return null;
    return correlationMatrix(derived.rMat);
  }, [derived]);

  /**
   * ========= HRP =========
   */
  const hrpW = useMemo(() => {
    if (!derived) return null;
    const w = hrpWeightsFromReturns(derived.rMat);
    return derived.validSymbols.map((sym, i) => ({
      __id: sym,
      symbol: sym,
      weight: w[i],
    }));
  }, [derived]);

  /**
   * ========= Optimization (Replaced with PGD / Simplex Projection Logic) =========
   */
  const opt = useMemo(() => {
    if (!derived) return null;

    const { rMat, validSymbols } = derived;
    const n = validSymbols.length;

    // 1. Prepare Annualized Data
    const muM = Array.from({ length: n }, (_, j) =>
      mean(rMat.map((row) => row[j]))
    );
    const muA = muM.map((x) => x * 12);
    const SigmaM = covarianceMatrix(rMat);
    const SigmaA = SigmaM.map((row) => row.map((v) => v * 12));

    // 2. Define Targets
    const finiteMu = muA.filter(Number.isFinite);
    const minMu = Math.min(...finiteMu);
    const maxMu = Math.max(...finiteMu);

    if (!Number.isFinite(minMu) || !Number.isFinite(maxMu) || minMu === maxMu) {
      return null;
    }

    const K = 90;
    const eps = (maxMu - minMu) * 0.02;
    const targets = Array.from({ length: K }, (_, i) => {
      const t = i / (K - 1);
      return (minMu + eps) * (1 - t) + (maxMu - eps) * t;
    });

    // 3. Optimization Loop
    const rows = [];
    let wPrev = Array(n).fill(1 / n);

    for (let i = 0; i < targets.length; i++) {
      const rTarget = targets[i];
      const w = portMinVarGivenReturn(SigmaA, muA, rTarget, {
        rho: 800,
        maxit: 5000,
        tol: 1e-10,
        w0: wPrev,
      });
      wPrev = w;

      const ret = dot(muA, w);
      const sd = Math.sqrt(Math.max(quadForm(SigmaA, w), 0));
      const sharpe = sd > 0 ? (ret - rf) / sd : NaN;
      const rs = sd > 0 ? ret / sd : NaN;

      const row = {
        __id: `pt_${i}`,
        RET: ret,
        SD: sd,
        "RET/SD": rs,
        Sharpe: sharpe,
      };
      validSymbols.forEach((sym, j) => (row[sym] = w[j]));
      rows.push(row);
    }

    // V07: 效率前緣只畫最小變異組合 (GMV) 以上的部分，下半段是無效率組合
    const finiteRows = rows.filter((r) => Number.isFinite(r.SD));
    const gmv = finiteRows.reduce((m, r) => (!m || r.SD < m.SD ? r : m), null);
    const frontier = finiteRows
      .filter((r) => !gmv || r.RET >= gmv.RET)
      .sort((a, b) => a.SD - b.SD);

    // V07: 第一列 Sharpe 若為 NaN，原本會一直卡在第一列
    let best = null;
    for (const r of rows) {
      if (!Number.isFinite(r.Sharpe)) continue;
      if (!best || r.Sharpe > best.Sharpe) best = r;
    }

    return { rows, frontier, best, muA, covA: SigmaA };
  }, [derived, rf]);

  const optFrontierChartData = useMemo(() => {
    if (!opt) return null;
    return opt.frontier.map((r) => ({
      __id: r.__id,
      sd: r.SD,
      ret: r.RET,
    }));
  }, [opt]);

  /**
   * ========= V09: Rolling weights =========
   */
  // 只在開 Rolling Weights 分頁或 DCA 選滾動權重時才計算，不拖慢其他功能
  const needRolling = active === "roll" || dcaWeightSrc.startsWith("roll_");
  const rolling = useMemo(() => {
    if (!derived || !needRolling) return null;
    return rollingWeights(derived.rDates, derived.rMat, rollWin, rf);
  }, [derived, rollWin, rf, needRolling]);

  // V09: Rolling Weights 分頁的權重列（圖與歷史表共用）
  const rollWeightRows = useMemo(() => {
    if (!derived || !rolling) return [];
    return rolling.map((r) => {
      const row = { __id: r.date, date: r.date };
      derived.validSymbols.forEach((sym, j) => (row[sym] = r[rollMethod][j]));
      return row;
    });
  }, [derived, rolling, rollMethod]);

  // V09: 滾動權重回測：第 t 個月底估的權重持有第 t+1 個月（每月調回目標權重），與等權 1/N 比較
  const rollBacktest = useMemo(() => {
    if (!derived || !rolling || rolling.length < 2) return null;
    const { rDates, rMat, validSymbols } = derived;
    const n = validSymbols.length;
    const pos = new Map(rDates.map((d, t) => [d, t]));
    const keys = [
      ["hrp", "Rolling HRP"],
      ["maxsharpe", "Rolling Max Sharpe"],
      ["gmv", "Rolling GMV"],
      ["eq", "Equal Weight 1/N"],
    ];
    const eq = Array(n).fill(1 / n);
    const rets = Object.fromEntries(keys.map(([k]) => [k, []]));
    const nav = [{ __id: rolling[0].date, date: rolling[0].date }];
    keys.forEach(([, name]) => (nav[0][name] = 1));
    for (let k = 0; k < rolling.length - 1; k++) {
      const t = pos.get(rolling[k].date);
      const next = rMat[t + 1];
      if (!next) break;
      const row = { __id: rDates[t + 1], date: rDates[t + 1] };
      keys.forEach(([key, name]) => {
        const w = key === "eq" ? eq : rolling[k][key];
        const r = dot(w, next);
        rets[key].push(r);
        row[name] = nav[nav.length - 1][name] * (1 + r);
      });
      nav.push(row);
    }
    const stats = keys.map(([key, name]) => {
      const r = rets[key];
      const annRet = mean(r) * 12;
      const annSd = stdev(r) * Math.sqrt(12);
      return {
        __id: key,
        Strategy: name,
        "Ann.Return": annRet,
        "Ann.SD": annSd,
        Sharpe: annSd > 0 ? (annRet - rf) / annSd : NaN,
        "MDD(%)": -maxDrawdownFromReturns(r) * 100,
      };
    });
    return { nav, stats, names: keys.map(([, name]) => name) };
  }, [derived, rolling, rf]);
  // IRPA_TOURNAMENT_EXPORT_V1: only comparable common-period OOS results.
  useEffect(() => {
    if (!rollBacktest?.stats?.length || !onComparisonData) return;
    const names = { hrp: "Rolling HRP", maxsharpe: "Rolling Max Sharpe", gmv: "Rolling GMV", eq: "等權重 1/N" };
    const months = Math.max(0, rollBacktest.nav.length - 1);
    const settingsId = JSON.stringify([sharedSettings?.symbols, sharedSettings?.startDate, sharedSettings?.endDate, sharedSettings?.baseCurrency, Number(sharedSettings?.windowMonths), Number(sharedSettings?.riskFreePct)]);
    onComparisonData({
      settingsId, startDate: rollBacktest.nav[1]?.date || "—", endDate: rollBacktest.nav.at(-1)?.date || "—",
      months, baseCurrency: sharedSettings?.baseCurrency || "TWD", windowMonths: rollWin,
      strategies: rollBacktest.stats.map(s => ({
        id: s.__id, name: names[s.__id] || s.Strategy, annualReturn: s["Ann.Return"],
        annualVolatility: s["Ann.SD"], sharpe: s.Sharpe, mddPct: s["MDD(%)"], months
      }))
    });
  }, [rollBacktest, onComparisonData, sharedSettings?.symbols, sharedSettings?.startDate, sharedSettings?.endDate, sharedSettings?.baseCurrency, sharedSettings?.windowMonths, sharedSettings?.riskFreePct, rollWin]);


  /**
   * ========= DCA vs Lump Sum =========
   */
  const dca = useMemo(() => {
    if (!derived) return null;
    const { meDates, mePricesMat, validSymbols } = derived;
    const n = validSymbols.length;

    // V09: 權重來源：手動 / 全樣本最佳化（固定權重）/ 滾動估計（每月底換一次目標權重）
    let w = null;
    let rollMap = null;
    if (dcaWeightSrc === "manual") {
      w = parseWeights(dcaWeightsStr, n);
      if (!w)
        return {
          error: `配置權重需為 ${n} 個以逗號分隔的數字（不可空白、不可為負），且總和>0`,
        };
    } else if (dcaWeightSrc === "full_hrp") {
      w = hrpW ? hrpW.map((x) => x.weight) : null;
    } else if (dcaWeightSrc === "full_maxsharpe") {
      w = opt?.best ? validSymbols.map((sym) => opt.best[sym]) : null;
    } else if (dcaWeightSrc === "full_gmv") {
      w = opt?.frontier?.[0]
        ? validSymbols.map((sym) => opt.frontier[0][sym])
        : null;
    } else {
      const key = dcaWeightSrc.replace("roll_", "");
      rollMap = new Map((rolling || []).map((r) => [r.date, r[key]]));
      if (!rollMap.size)
        return {
          error: `滾動視窗 ${rollWin} 個月：資料月數需大於視窗月數（目前共 ${derived.rDates.length} 個月報酬），請拉長資料期間或縮短視窗`,
        };
    }
    if (!w && !rollMap)
      return { error: "全樣本最佳化權重算不出來（資料不足）" };
    // 第 t 個月底投入／再平衡用的目標權重（滾動：只用到該月底為止的報酬估計）
    const wAt = (t) => (rollMap ? rollMap.get(meDates[t]) : w);

    // V08: 只用「所有資產都有價格」的月份；單筆投入在第一個這種月份進場（= DCA 第一筆），
    // 本金 = DCA 總投入，兩者可直接比較
    const validT = meDates
      .map((_, t) => t)
      .filter((t) => mePricesMat[t].every((p) => p != null && p > 0))
      .filter((t) => !rollMap || rollMap.has(meDates[t])); // V09: 滾動從第一個完整視窗開始
    const totalInv = validT.length * dcaAmount;

    const shares = Array(n).fill(0);
    const lumpShares = Array(n).fill(0);
    // V08: 再平衡：把持股市值依目標權重重新分配（不改變總市值，不計交易成本與稅）
    const rebalance = (sh, px, w) => {
      const v = sh.reduce((acc, s, j) => acc + s * px[j], 0);
      for (let j = 0; j < n; j++) sh[j] = (v * w[j]) / px[j];
    };

    const series = [];
    const retD = []; // DCA 時間加權月報酬
    const retL = []; // Lump Sum 月報酬
    const snapD = []; // 每個月底投入、再平衡後的持股（日資料回撤用）
    const snapL = [];
    let invested = 0;

    validT.forEach((t, k) => {
      const px = mePricesMat[t];
      const w = wAt(t);
      const value = (sh) => sh.reduce((acc, s, j) => acc + s * px[j], 0);
      if (k === 0)
        for (let j = 0; j < n; j++) lumpShares[j] = (totalInv * w[j]) / px[j];

      const dcaBefore = value(shares); // 本期投入前的市值
      invested += dcaAmount;
      for (let j = 0; j < n; j++) shares[j] += (dcaAmount * w[j]) / px[j];

      if (k > 0 && isRebalanceMonth(meDates[t], dcaRebal)) {
        rebalance(shares, px, w);
        rebalance(lumpShares, px, w);
      }

      snapD.push([...shares]);
      snapL.push([...lumpShares]);
      const wealth = value(shares);
      const lump = value(lumpShares);
      if (k > 0) {
        const prev = series[k - 1];
        retD.push(
          prev["DCA Portfolio"] > 0
            ? dcaBefore / prev["DCA Portfolio"] - 1
            : NaN
        );
        retL.push(prev["Lump Sum"] > 0 ? lump / prev["Lump Sum"] - 1 : NaN);
      }

      series.push({
        __id: meDates[t],
        date: meDates[t],
        "Total Invested": invested,
        "DCA Portfolio": wealth,
        "Lump Sum": lump,
      });
    });

    if (!series.length) return { series, stats: [] };

    const startDate = series[0].date;
    const endDate = series[series.length - 1].date;
    const finalD = series[series.length - 1]["DCA Portfolio"];
    const finalL = series[series.length - 1]["Lump Sum"];

    // V08: 目前距前高跌幅改用日資料
    const cumIdx = (rets) =>
      rets.reduce((acc, x) => [...acc, acc[acc.length - 1] * (1 + x)], [1]);
    const dailyRows = dailyBySym?.[validSymbols[0]] || [];
    const dailyDates = dailyRows.map((d) => d.date);
    const dailyPx = dailyDates.map((_, i) =>
      validSymbols.map((sym) => dailyBySym[sym]?.[i]?.price)
    );
    const seriesDates = series.map((x) => x.date);
    const curDdDca = dailyCurrentDrawdown(
      dailyDates,
      dailyPx,
      seriesDates,
      snapD,
      cumIdx(retD)
    );
    const curDdLump = dailyCurrentDrawdown(
      dailyDates,
      dailyPx,
      seriesDates,
      snapL,
      cumIdx(retL)
    );

    // V07: 兩種策略都用「策略最大回撤」（見 strategyMaxDrawdown）。
    // V08: 改用日資料（月底資料會低估），沒有日資料時退回月底資料。
    // DCA 每期月底投入後才計算資產，該期投入的資金尚未承受波動。
    const mddDca = strategyMaxDrawdown(
      dailyStrategyPoints(
        dailyDates,
        dailyPx,
        series,
        snapD,
        "DCA Portfolio",
        dcaAmount
      )
    );
    const mddLump = strategyMaxDrawdown(
      dailyStrategyPoints(
        dailyDates,
        dailyPx,
        series,
        snapL,
        "Lump Sum",
        0
      ).map((p) => ({ ...p, invested: totalInv }))
    );

    const stats = [
      {
        __id: "dca",
        Strategy: "Regular Savings (DCA)",
        ...strategyMetrics({
          rets: retD,
          flows: [
            ...series.map((x) => ({ date: x.date, amt: -dcaAmount })),
            { date: endDate, amt: finalD },
          ],
          wealth: finalD,
          invested: totalInv,
          mdd: mddDca,
          rf,
          curDD: curDdDca,
        }),
      },
      {
        __id: "lump",
        Strategy: "Lump Sum",
        ...strategyMetrics({
          rets: retL,
          flows: [
            { date: startDate, amt: -totalInv },
            { date: endDate, amt: finalL },
          ],
          wealth: finalL,
          invested: totalInv,
          mdd: mddLump,
          rf,
          curDD: curDdLump,
        }),
      },
    ];

    return { series, stats };
  }, [
    derived,
    dcaAmount,
    dcaWeightsStr,
    dcaRebal,
    rf,
    dailyBySym,
    dcaWeightSrc,
    hrpW,
    opt,
    rolling,
    rollWin,
  ]);

  // ✅DCA：初始化 Brush 範圍
  useEffect(() => {
    if (dca?.series && dca.series.length) {
      setDcaBrush({ startIndex: 0, endIndex: dca.series.length - 1 });
    }
  }, [dca?.series?.length]);

  // ✅DCA：依 Brush 切片後的資料
  const dcaSeriesZoom = useMemo(
    () => (dca?.series ? applyBrush(dca.series, dcaBrush) : null),
    [dca?.series, dcaBrush]
  );

  /**
   * ========= Price Performance (clean view) =========
   */
  const pricePlotData = useMemo(() => {
    if (!derived) return null;
    const { meDates, mePricesMat, validSymbols } = derived;
    return meDates.map((date, i) => {
      const row = { date };
      validSymbols.forEach((sym, j) => (row[sym] = mePricesMat[i][j]));
      return row;
    });
  }, [derived]);

  // ✅Annualized 底圖：初始化 Brush 範圍
  useEffect(() => {
    if (pricePlotData && pricePlotData.length) {
      setAnnBrush({ startIndex: 0, endIndex: pricePlotData.length - 1 });
    }
  }, [pricePlotData?.length]);

  // ✅Annualized 底圖：依 Brush 切片後的資料
  const pricePlotDataZoom = useMemo(
    () => applyBrush(pricePlotData, annBrush),
    [pricePlotData, annBrush]
  );

  /**
   * ========= Seasonality =========
   */
  const seasonality = useMemo(() => {
    if (!dailyBySym || !derived || !seasonSymbol) return null;

    // 若選擇的 symbol 不在資料中（如打字時），回傳 null 避免報錯
    if (!dailyBySym[seasonSymbol]) return null;

    const pts = dailyBySym[seasonSymbol].filter((d) => d.price != null);
    const dailyR = [];
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1].price;
      const cur = pts[i].price;
      if (prev <= 0) continue;
      dailyR.push({ date: pts[i].date, ret: cur / prev - 1 });
    }

    const me = monthEndPoints(pts, dataEndISO);
    const mR = pctReturnsFromPrices(me);

    // V07: 未完成月份 → 以最新價對上個月底價算 MTD
    let mtd = null;
    const meAll = monthEndPoints(pts, null);
    if (meAll.length > me.length && me.length) {
      const last = meAll[meAll.length - 1];
      const base = me[me.length - 1];
      if (base.price > 0)
        mtd = { date: last.date, ret: last.price / base.price - 1 };
    }

    return buildCalendarTable(mR, dailyR, nY === "all" ? 9999 : Number(nY), mtd);
  }, [dailyBySym, derived, seasonSymbol, nY, dataEndISO]);

  async function runAI() {
    if (!seasonality) return;
    setAiLoading(true);
    setAiOut("AI 正在深度分析數據表格，請稍候...");

    const payload = {
      symbol: seasonSymbol,
      years: seasonality.years,
      months: seasonality.months,
      table: seasonality.table,
      avg: seasonality.avg,
      mtd: seasonality.mtd,
    };

    const prompt = [
      "你是一位財務學者。",
      "請分析下面的月報酬(%)與年度最大回撤 MDD(%) 表格，其中 'Avg' 是歷史平均。",
      "策略：1) Avg 正機率>70%持有。2) 未來3月Avg總和>5買入。",
      "表格中 null 代表尚無資料；mtd 標示的格子是未完成月份的月初至今報酬，不計入 Avg，當年 ANN 為年初至今。",
      "請以繁體中文回覆，並包含風險提示與可操作建議。",
      promptText ? `額外指令：${promptText}` : "",
      "",
      "資料：",
      JSON.stringify(payload, null, 2),
    ].join("\n");

    if (!GEMINI_PROXY) {
      setAiOut("尚未設定 Gemini 代理，無法取得實際 AI 分析。");
      setAiLoading(false);
      return;
    }

    try {
      // V09: 只送 prompt 給 Worker，模型與金鑰由 Worker 決定
      const res = await fetch(GEMINI_PROXY, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const json = await res.json().catch(() => null);
      // V07: 顯示 Gemini 回傳的實際錯誤原因（額度、金鑰、模型名稱等）
      if (!res.ok) {
        throw new Error(
          json?.error?.message || `HTTP ${res.status} ${res.statusText}`
        );
      }
      const cand = json?.candidates?.[0];
      const text = cand?.content?.parts?.map((p) => p.text || "").join("");
      if (text) {
        setAiOut(text);
      } else {
        const reason =
          cand?.finishReason || json?.promptFeedback?.blockReason || "未知";
        setAiOut(`AI 回應異常（沒有文字內容，原因：${reason}）`);
      }
    } catch (e) {
      setAiOut(`AI 分析失敗：${e.message}（請檢查 API Key / 網路 / CORS）`);
    } finally {
      setAiLoading(false);
    }
  }

  /**
   * =========================
   * Styles
   * =========================
   */
  const card = {
    color: "#e5e7eb",
    background: "#262626",
    border: "1px solid #404040",
    borderRadius: 16,
    padding: 14,
    boxShadow: "0 1px 10px rgba(0,0,0,0.04)",
  };
  const label = {
    fontWeight: 900,
    fontSize: 12,
    marginBottom: 6,
    color: "#e5e7eb",
  };
  const input = {
    width: "100%",
    padding: 10,
    borderRadius: 12,
    background: "#242428",
    color: "#e5e7eb",
    colorScheme: "dark",
    border: "1px solid #52525b",
  };

  /**
   * =========================
   * Render
   * =========================
   */
  if (!entries.length) return null;
  return (
    <div
      className="irpa-advanced-research"
      style={{
        minHeight: "650px",
        color: "#e5e7eb",
        background: "#15151b",
        padding: 18,
        fontFamily: "system-ui",
      }}
    >
      <style>{`
        .irpa-advanced-research, .irpa-advanced-research * { box-sizing: border-box; }
        .irpa-advanced-research { color-scheme: dark; }
        .irpa-advanced-research table { background: #202027; color: #e5e7eb; }
        .irpa-advanced-research thead { background: #2d2d34; }
        .irpa-advanced-research th, .irpa-advanced-research td { color: #e5e7eb; border-color: #404040 !important; }
        .irpa-advanced-research tbody tr:nth-child(even) { background-color: #24242b; }
        .irpa-advanced-research tbody tr:hover { background-color: #31313b; }
        .irpa-advanced-research th { background: #303039; color: #f5f5f5 !important; }
        .irpa-advanced-research td { color: #e5e7eb; }
        .irpa-advanced-research button { color-scheme: dark; }
        .irpa-advanced-research input, .irpa-advanced-research select, .irpa-advanced-research textarea { background: #242428; border-color: #52525b; color: #e5e7eb; color-scheme: dark; }
        .irpa-advanced-research input::placeholder { color: #a3a3a3; }
        .irpa-advanced-research button:not(:disabled) { color: #e5e7eb; }
        .irpa-advanced-research button:disabled { opacity: .45; cursor: not-allowed; }
        .irpa-advanced-research .recharts-cartesian-grid line { stroke: #45454d; }
        .irpa-advanced-research .recharts-cartesian-axis line, .irpa-advanced-research .recharts-cartesian-axis-tick-line { stroke: #52525b; }
        .irpa-advanced-research .recharts-cartesian-axis-tick-value, .irpa-advanced-research .recharts-legend-item-text { fill: #bdbdc7 !important; color: #bdbdc7 !important; }
        .irpa-advanced-research .recharts-default-tooltip { background-color: #1f1f25 !important; border: 1px solid #52525b !important; border-radius: 8px; color: #f5f5f5 !important; }
        .irpa-advanced-research .recharts-tooltip-label, .irpa-advanced-research .recharts-tooltip-item { color: #f5f5f5 !important; }
      `}</style>
      <div style={{ maxWidth: 1250, margin: "0 auto" }}>
        <h1 style={{ margin: "6px 0 14px", fontSize: 22, fontWeight: 950 }}>
          整合研究｜{hostTab === "market" ? "市場資料" : hostTab === "portfolio" ? "投資組合最佳化" : "策略回測"}
        </h1>

        <div
          style={{ display: "grid", gridTemplateColumns: "minmax(270px, 330px) minmax(0, 1fr)", gap: 14 }}
        >
          {/* 共用研究設定由五分頁父層管理；行情只從 IRPA 後端讀取。 */}
          {/* Sidebar */}
          <div style={card}>
            <div style={{ fontWeight: 950, marginBottom: 8 }}>模型參數設定</div>

            <div style={{padding:10,background:"#1c1c23",border:"1px solid #404040",borderRadius:8,fontSize:12,color:"#cbd5e1"}}>
              <strong>與五大分頁共用設定</strong>
              <p>股票：{symbols.join("、")}</p>
              <p>指定行情期間：{start} ～ {end}</p>
              <p>共用 Rolling 視窗：{rollWin} 個月（先訓練，再測試下個月）</p>
              <p>有效共同月報酬：{derived?.rDates?.length ?? "尚未載入"} 期；{derived?.rDates?.[0] ?? "—"} ～ {derived?.rDates?.at(-1) ?? "—"}</p>
              <p>Rolling 預估樣本外：{derived?.rDates?.length > rollWin ? `${derived.rDates[rollWin]} ～ ${derived.rDates.at(-1)}（約 ${derived.rDates.length-rollWin} 期）` : "共同月報酬尚不足，請擴大期間或縮短視窗"}</p>
              <p>季節性：{nY === "all" ? "指定期間全部有效月份" : `額外篩選最近 ${nY} 年`}</p>
              <p>基準幣別：{sharedSettings?.baseCurrency || "TWD"}；無風險利率：{(rf*100).toFixed(2)}%</p>
              <p>請在上方「共用研究設定」修改，這裡不再使用獨立的選股／下載頁。</p>
            </div>

            <hr style={{ margin: "14px 0" }} />

            <div style={{ fontWeight: 950, marginBottom: 8 }}>
              投資模擬設定 (DCA)
            </div>
            <div style={{ marginTop: 10 }}>
              <div style={label}>每月投入金額</div>
              <input
                type="number"
                min="100"
                value={dcaAmount}
                onChange={(e) => setDcaAmount(Number(e.target.value))}
                style={input}
              />
            </div>
            <div style={{ marginTop: 10 }}>
              <div style={label}>配置權重 (逗號隔開)</div>
              <input
                value={dcaWeightsStr}
                onChange={(e) => setDcaWeightsStr(e.target.value)}
                style={input}
              />
              <div style={{ fontSize: 12, color: "#a3a3a3", marginTop: 6 }}>
                例：資產數=3 → 0.4, 0.3, 0.3
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <div style={label}>權重來源</div>
              <select
                value={dcaWeightSrc}
                onChange={(e) => setDcaWeightSrc(e.target.value)}
                style={input}
              >
                <option value="manual">手動（上面的配置權重）</option>
                <option value="full_hrp">全樣本 HRP</option>
                <option value="full_maxsharpe">全樣本 最大 Sharpe</option>
                <option value="full_gmv">全樣本 最小變異 (GMV)</option>
                <option value="roll_hrp">滾動 HRP</option>
                <option value="roll_maxsharpe">滾動 最大 Sharpe</option>
                <option value="roll_gmv">滾動 最小變異 (GMV)</option>
              </select>
            </div>
            <div style={{ marginTop: 10 }}>
              <div style={label}>滾動視窗（月）</div>
              <input
                type="number"
                min="3"
                value={rollWin}
                onChange={(e) => onSharedSettingsChange?.(prev=>({...prev,windowMonths:e.target.value}))}
                style={input}
              />
              <div style={{ fontSize: 12, color: "#a3a3a3", marginTop: 6 }}>
                例：60 → 用第 1~60 個月估權重給第 61 個月用，第 2~61 個月估給第
                62 個月用
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <div style={label}>再平衡頻率</div>
              <select
                value={dcaRebal}
                onChange={(e) => setDcaRebal(e.target.value)}
                style={input}
              >
                <option value="none">不再平衡（買入持有）</option>
                <option value="annual">每年（12 月底）</option>
                <option value="quarterly">每季（3/6/9/12 月底）</option>
                <option value="monthly">每月</option>
              </select>
            </div>

            <hr style={{ margin: "14px 0" }} />

            <div style={{ fontWeight: 950, marginBottom: 8 }}>
              月度季節性設定
            </div>

            <div style={{ marginTop: 10 }}>
              <div style={label}>Select Symbol</div>
              <select
                value={seasonSymbol}
                onChange={(e) => setSeasonSymbol(e.target.value)}
                style={input}
                disabled={!dailyBySym}
              >
                {(dailyBySym ? Object.keys(dailyBySym) : []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginTop: 10 }}>
              <div style={label}>季節性日期篩選</div>
              <select value={nY} onChange={e=>setNY(e.target.value)} style={input}>
                <option value="all">使用指定行情期間內全部有效月份</option>
                {[1,3,5,10,20].map(years=><option key={years} value={String(years)}>最近 {years} 年（額外篩選）</option>)}
              </select>
            </div>
            {false && (

            <div style={{ marginTop: 10 }}>
              <div style={label}>額外指令給 AI</div>
              <input
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                style={input}
              />
            </div>
            )}

            <button
              onClick={fetchData}
              disabled={loading}
              style={{
                marginTop: 14,
                width: "100%",
                padding: "12px 14px",
                borderRadius: 14,
                border: "1px solid #2563eb",
                background: loading ? "#93c5fd" : "#2563eb",
                color: "#fff",
                cursor: loading ? "not-allowed" : "pointer",
                fontWeight: 950,
                fontSize: 16,
              }}
            >
              {loading ? "處理中..." : "執行分析 (Submit)"}
            </button>

            <div
              style={{
                marginTop: 10,
                textAlign: "center",
                fontWeight: 900,
                color: statusMsg.startsWith("錯誤") ? "#dc2626" : "#111827",
              }}
            >
              {statusMsg}
            </div>

            <div style={{ marginTop: 10, fontSize: 12, color: "#a3a3a3" }}>
              提醒：進階研究透過 IRPA 後端取得行情。請留意核心模型與進階圖表的交易日、月末樣本對齊及報酬統計口徑。
            </div>
          </div>

          {/* Main */}
          <div style={card}>
            <nav aria-label="進階研究子功能" style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:14}}>
              {entries.map(([key,title])=><button key={key} type="button" onClick={()=>setActive(key)}
                style={{padding:"9px 12px",borderRadius:8,border:"1px solid #52525b",cursor:"pointer",fontWeight:700,
                  color:active===key?"#ffffff":"#d4d4d8",background:active===key?"#1d4ed8":"#27272a"}}>{title}</button>)}
            </nav>

            {!derived ? (
              <div style={{ padding: 14, color: "#a3a3a3" }}>
                先按左側 <b>Submit</b> 抓資料後，才會出現各 Tab 的圖表/表格。
              </div>
            ) : (
              <div style={{ paddingTop: 12 }}>
                {/* Risk */}
                {active === "risk" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Monthly Returns (Risk profile)
                    </div>

                    {/* ✅主圖：顯示 Brush 選到的範圍 */}
                    <div style={{ height: 320 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={riskPlotDataZoom}>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                          />
                          <XAxis dataKey="date" minTickGap={30} />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          {displaySymbols.map((sym, i) => (
                            <Line
                              key={sym}
                              type="monotone"
                              dataKey={sym}
                              dot={false}
                              strokeWidth={2}
                              stroke={PALETTE[i % PALETTE.length]}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* ✅縮圖：拖曳做局部放大 */}
                    <div
                      style={{
                        marginTop: 10,
                        fontSize: 12,
                        color: "#a3a3a3",
                        fontWeight: 900,
                      }}
                    >
                      局部放大（拖曳下面選取範圍）
                    </div>
                    <div style={{ height: 110 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={riskPlotData || []}>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                          />
                          <XAxis dataKey="date" hide />
                          <YAxis hide />
                          {displaySymbols.map((sym, i) => (
                            <Line
                              key={sym}
                              type="monotone"
                              dataKey={sym}
                              dot={false}
                              strokeWidth={1.5}
                              stroke={PALETTE[i % PALETTE.length]}
                            />
                          ))}
                          <Brush
                            dataKey="date"
                            height={22}
                            travellerWidth={10}
                            startIndex={riskBrush.startIndex}
                            endIndex={riskBrush.endIndex}
                            onChange={(r) => r && setRiskBrush(r)}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    <div style={{ marginTop: 14 }}>
                      <DataTable
                        title="Stats (Annualized)"
                        columns={[
                          {
                            key: "Symbol",
                            label: "Symbol",
                            align: "left",
                            bold: true,
                          },
                          {
                            key: "Ann.Return",
                            label: "Ann.Return",
                            fmt: (v) => fmt4(v),
                          },
                          {
                            key: "Ann.SD",
                            label: "Ann.SD",
                            fmt: (v) => fmt4(v),
                          },
                          {
                            key: "Sharpe",
                            label: "Sharpe",
                            fmt: (v) => fmt4(v),
                          },
                          {
                            key: "MDD(%)",
                            label: "MDD(%)",
                            fmt: (v) => fmt2(v),
                          },
                        ]}
                        rows={statsTable}
                        pageSizeDefault={10}
                      />
                    </div>
                  </>
                )}

                {/* Correlation */}
                {active === "cor" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Correlation Matrix (monthly returns)
                    </div>
                    <div
                      style={{
                        overflowX: "auto",
                        border: "1px solid #404040",
                        borderRadius: 12,
                      }}
                    >
                      <table
                        style={{
                          width: "100%",
                          borderCollapse: "collapse",
                          minWidth: 680,
                        }}
                      >
                        <thead>
                          <tr>
                            <th
                              style={{
                                padding: 10,
                                borderBottom: "1px solid #404040",
                              }}
                            />
                            {displaySymbols.map((s) => (
                              <th
                                key={s}
                                style={{
                                  padding: 10,
                                  borderBottom: "1px solid #404040",
                                  textAlign: "right",
                                }}
                              >
                                {s}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {displaySymbols.map((rowSym, i) => (
                            <tr key={rowSym}>
                              <td
                                style={{
                                  padding: 10,
                                  borderBottom: "1px solid #404040",
                                  fontWeight: 900,
                                }}
                              >
                                {rowSym}
                              </td>
                              {displaySymbols.map((colSym, j) => {
                                const v = corMat[i][j];
                                return (
                                  <td
                                    key={colSym}
                                    style={{
                                      padding: 10,
                                      borderBottom: "1px solid #404040",
                                      textAlign: "right",
                                      background: corBg(v),
                                      color: "#f8fafc",
                                      fontWeight: i === j ? 950 : 700,
                                    }}
                                  >
                                    {Number.isFinite(v) ? v.toFixed(3) : "-"}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div
                      style={{ marginTop: 10, fontSize: 12, color: "#a3a3a3" }}
                    >
                      色彩：正相關偏綠、負相關偏紅。
                    </div>
                  </>
                )}

                {/* HRP */}
                {active === "hrp" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Static HRP Portfolio Weights（全樣本）
                    </div>
                    <div style={{ height: 360 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={hrpW}>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                          />
                          <XAxis dataKey="symbol" />
                          <YAxis />
                          <Tooltip />
                          <Bar dataKey="weight" name="Weight" fill="#a78bfa" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <DataTable
                        title="HRP Weights"
                        columns={[
                          {
                            key: "symbol",
                            label: "Symbol",
                            align: "left",
                            bold: true,
                          },
                          {
                            key: "weight",
                            label: "Weight",
                            fmt: (v) => fmt4(v),
                          },
                        ]}
                        rows={hrpW}
                        pageSizeDefault={10}
                      />
                    </div>
                  </>
                )}

                {/* Optimization */}
                {active === "opt" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Static Portfolio Optimization (Efficient Frontier，全樣本)
                    </div>

                    {!opt ? (
                      <div style={{ color: "#a3a3a3" }}>
                        資料不足或計算失敗。
                      </div>
                    ) : (
                      <>
                        <div style={{ height: 400 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <ScatterChart
                              margin={{
                                top: 20,
                                right: 30,
                                bottom: 30,
                                left: 20,
                              }}
                            >
                              <CartesianGrid strokeDasharray="3 3" />
                              <XAxis
                                type="number"
                                dataKey="sd"
                                name="Risk (SD)"
                                domain={["dataMin", "dataMax"]}
                                tickFormatter={(x) => x.toFixed(2)}
                                padding={{ left: 10, right: 10 }}
                                label={{
                                  value: "Risk",
                                  position: "insideBottom",
                                  offset: -10,
                                }}
                              />
                              <YAxis
                                type="number"
                                dataKey="ret"
                                name="Return"
                                domain={["dataMin", "dataMax"]}
                                tickFormatter={(y) => y.toFixed(2)}
                                padding={{ top: 10, bottom: 10 }}
                                label={{
                                  value: "Ret",
                                  angle: -90,
                                  position: "insideLeft",
                                  offset: -5,
                                }}
                              />
                              <Tooltip
                                cursor={{ strokeDasharray: "3 3" }}
                                formatter={(v) =>
                                  Number.isFinite(Number(v))
                                    ? Number(v).toFixed(4)
                                    : "-"
                                }
                                labelFormatter={() => ""}
                              />
                              <Legend verticalAlign="top" height={36} />

                              <Scatter
                                name="Feasible Set"
                                data={optFrontierChartData}
                                fill="#00008b"
                                line={false}
                                shape="circle"
                              />

                              {opt?.best && (
                                <Scatter
                                  name="Max Sharpe"
                                  data={[
                                    { sd: opt.best.SD, ret: opt.best.RET },
                                  ]}
                                  fill="red"
                                  shape="circle"
                                >
                                  <ZAxis range={[100, 100]} />
                                </Scatter>
                              )}
                            </ScatterChart>
                          </ResponsiveContainer>
                        </div>

                        <div
                          style={{
                            marginTop: 12,
                            padding: 12,
                            border: "1px solid #404040",
                            borderRadius: 12,
                          }}
                        >
                          <div style={{ fontWeight: 950, marginBottom: 8 }}>
                            Max Sharpe Portfolio (Frontier 內最佳)
                          </div>
                          {opt.best ? (
                            <>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(4, 1fr)",
                                  gap: 10,
                                }}
                              >
                                <div>
                                  <b>RET</b>: {fmt4(opt.best.RET)}
                                </div>
                                <div>
                                  <b>SD</b>: {fmt4(opt.best.SD)}
                                </div>
                                <div>
                                  <b>RET/SD</b>: {fmt4(opt.best["RET/SD"])}
                                </div>
                                <div>
                                  <b>Sharpe</b>: {fmt4(opt.best.Sharpe)}
                                </div>
                              </div>

                              <div style={{ marginTop: 10, overflowX: "auto" }}>
                                <table
                                  style={{
                                    width: "100%",
                                    borderCollapse: "collapse",
                                    minWidth: 520,
                                  }}
                                >
                                  <thead>
                                    <tr>
                                      <th
                                        style={{
                                          padding: 10,
                                          borderBottom: "1px solid #404040",
                                          textAlign: "left",
                                        }}
                                      >
                                        Symbol
                                      </th>
                                      <th
                                        style={{
                                          padding: 10,
                                          borderBottom: "1px solid #404040",
                                          textAlign: "right",
                                        }}
                                      >
                                        Weight
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {displaySymbols.map((s) => (
                                      <tr key={s}>
                                        <td
                                          style={{
                                            padding: 10,
                                            borderBottom: "1px solid #404040",
                                            fontWeight: 900,
                                          }}
                                        >
                                          {s}
                                        </td>
                                        <td
                                          style={{
                                            padding: 10,
                                            borderBottom: "1px solid #404040",
                                            textAlign: "right",
                                          }}
                                        >
                                          {fmt4(opt.best[s])}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          ) : (
                            <div>無法計算。</div>
                          )}
                        </div>

                        <div style={{ marginTop: 12 }}>
                          <DataTable
                            title="Frontier DataTable"
                            columns={[
                              { key: "RET", label: "RET", fmt: (v) => fmt4(v) },
                              { key: "SD", label: "SD", fmt: (v) => fmt4(v) },
                              {
                                key: "RET/SD",
                                label: "RET/SD",
                                fmt: (v) => fmt4(v),
                              },
                              ...displaySymbols.map((s) => ({
                                key: s,
                                label: s,
                                fmt: (v) => fmt4(v),
                              })),
                            ]}
                            rows={opt.rows}
                            pageSizeDefault={10}
                            searchPlaceholder="Search (e.g., AAPL, 0.2...)"
                          />
                        </div>

                        <div
                          style={{
                            marginTop: 10,
                            fontSize: 12,
                            color: "#a3a3a3",
                          }}
                        >
                          註：此處使用 Simplex Projection 與 PGD
                          演算法，在給定目標報酬下尋找最小風險組合。
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* DCA */}
                {active === "dca" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Wealth Growth: DCA vs Lump Sum
                    </div>
                    {dca?.error ? (
                      <div style={{ color: "#dc2626", fontWeight: 950 }}>
                        {dca.error}
                      </div>
                    ) : (
                      <>
                        {/* ✅主圖：顯示 Brush 選到的範圍 */}
                        <div style={{ height: 380 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            {/* V08: ComposedChart 才會畫出 <Line>；key 讓切換再平衡／權重來源時重播動畫 */}
                            <ComposedChart
                              key={`${dcaRebal}-${dcaWeightSrc}`}
                              data={dcaSeriesZoom || []}
                            >
                              <CartesianGrid
                                vertical={false}
                                strokeDasharray="3 3"
                              />

                              {/* ✅ 還原：X 軸維持原本間隔（不密） */}
                              <XAxis dataKey="date" minTickGap={30} />

                              {/* ✅ 保留：Y 軸用千分位 */}
                              <YAxis
                                width={92}
                                tickFormatter={(v) => fmtInt(v)}
                              />

                              {/* ✅ 保留：Tooltip 數字千分位 */}
                              <Tooltip
                                formatter={(v, name) => [fmtInt(v), name]}
                              />
                              <Legend />

                              {/* ✅ Lump Sum 本金（即 DCA 總投入） */}
                              <ReferenceLine
                                y={
                                  dca.series.length
                                    ? dca.series[dca.series.length - 1][
                                        "Total Invested"
                                      ]
                                    : 0
                                }
                                label="Initial Investment"
                                stroke="green"
                                strokeDasharray="3 3"
                              />

                              <Area
                                type="monotone"
                                dataKey="DCA Portfolio"
                                name="DCA Portfolio"
                                stroke={PALETTE[0]}
                                strokeWidth={2}
                                fillOpacity={0.12}
                                fill={PALETTE[0]}
                              />
                              <Line
                                type="monotone"
                                dataKey="Lump Sum"
                                name="Lump Sum"
                                stroke={PALETTE[3]}
                                strokeWidth={2}
                                dot={false}
                              />
                              <Line
                                type="monotone"
                                dataKey="Total Invested"
                                name="Total Invested"
                                stroke="#6b7280"
                                strokeDasharray="6 4"
                                strokeWidth={2}
                                dot={false}
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>

                        {/* ✅縮圖：拖曳做局部放大 */}
                        <div
                          style={{
                            marginTop: 10,
                            fontSize: 12,
                            color: "#a3a3a3",
                            fontWeight: 900,
                          }}
                        >
                          局部放大（拖曳下面選取範圍）
                        </div>
                        <div style={{ height: 120 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={dca.series || []}>
                              <CartesianGrid
                                vertical={false}
                                strokeDasharray="3 3"
                              />
                              <XAxis dataKey="date" hide />
                              <YAxis hide />
                              <Area
                                type="monotone"
                                dataKey="DCA Portfolio"
                                stroke={PALETTE[0]}
                                strokeWidth={1.5}
                                fillOpacity={0.08}
                                fill={PALETTE[0]}
                              />
                              <Line
                                type="monotone"
                                dataKey="Lump Sum"
                                stroke={PALETTE[3]}
                                strokeWidth={1.5}
                                dot={false}
                              />
                              <Brush
                                dataKey="date"
                                height={22}
                                travellerWidth={10}
                                startIndex={dcaBrush.startIndex}
                                endIndex={dcaBrush.endIndex}
                                onChange={(r) => r && setDcaBrush(r)}
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>

                        {/* V08: 指標多，改成「指標為列、策略為欄」的轉置表 */}
                        <div
                          style={{
                            marginTop: 12,
                            border: "1px solid #404040",
                            borderRadius: 12,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              padding: 10,
                              fontWeight: 950,
                              background: "#242428",
                            }}
                          >
                            Performance Comparison
                          </div>
                          <div style={{ overflowX: "auto" }}>
                            <table
                              style={{
                                width: "100%",
                                borderCollapse: "collapse",
                              }}
                            >
                              <thead>
                                <tr>
                                  {[
                                    "Metric",
                                    ...dca.stats.map((s) => s.Strategy),
                                  ].map((h, i) => (
                                    <th
                                      key={h}
                                      style={{
                                        padding: 10,
                                        borderBottom: "1px solid #404040",
                                        textAlign: i ? "right" : "left",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {DCA_METRICS.map(([key, lbl, f]) => (
                                  <tr key={key}>
                                    <td
                                      style={{
                                        padding: 10,
                                        borderBottom: "1px solid #404040",
                                        fontWeight: 900,
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {lbl}
                                    </td>
                                    {dca.stats.map((s) => (
                                      <td
                                        key={s.__id}
                                        style={{
                                          padding: 10,
                                          borderBottom: "1px solid #404040",
                                          textAlign: "right",
                                          fontWeight: 600,
                                          whiteSpace: "nowrap",
                                        }}
                                      >
                                        {f(s[key])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div
                            style={{
                              padding: 10,
                              fontSize: 12,
                              color: "#a3a3a3",
                              lineHeight: 1.6,
                            }}
                          >
                            <div style={{ marginBottom: 8 }}>
                              <b>年化報酬率</b>（左邊 = 每筆投入 ×
                              複利滾到期末，右邊 = 期末資產 W）
                              <div
                                style={{
                                  fontFamily: "monospace",
                                  margin: "4px 0 0 12px",
                                }}
                              >
                                定期定額 IRR：C × (1+IRR)^(T−t₀) + C ×
                                (1+IRR)^(T−t₁) + … + C × (1+IRR)^(T−tₙ) = W
                                <br />
                                單筆投入 CAGR：P × (1+CAGR)^T = W ⇒ CAGR = (W ÷
                                P)^(1/T) − 1
                              </div>
                              <div style={{ marginLeft: 12 }}>
                                C = 每月投入金額，P = 期初本金，t =
                                該筆投入的時點（年），T =
                                期末時點（年）。單筆投入只有一筆投入，是 IRR
                                的特例，所以就是 CAGR。 IRR =
                                投入的錢實際一年平均賺幾 %，會受投入時點影響。
                              </div>
                            </div>
                            波動、Sharpe、Sortino、勝率以扣除當月新投入資金後的月報酬計算（每月報酬
                            = 本月底投入前資產 ÷ 上月底資產 −
                            1），只反映組合本身漲跌。 Sharpe = (年化報酬 −
                            無風險利率) ÷
                            年化波動，每承擔一單位波動換到多少超額報酬；Sortino
                            同概念但只把下跌的波動算進風險；Calmar = 年化報酬率
                            ÷ 最大回撤，三者都是愈高愈好。 最長套牢期間 =
                            跌破前高到重新站回前高最久幾個月；最大連續跌幅 =
                            連續下跌月份的累積跌幅；最大回撤與目前距前高跌幅以日資料計算。
                            再平衡：
                            {
                              {
                                none: "不再平衡",
                                annual: "每年",
                                quarterly: "每季",
                                monthly: "每月",
                              }[dcaRebal]
                            }
                            （不計交易成本與稅）。 權重來源：
                            {
                              {
                                manual: "手動配置權重",
                                full_hrp:
                                  "全樣本 HRP（用整段資料估計，含後見之明）",
                                full_maxsharpe:
                                  "全樣本最大 Sharpe（用整段資料估計，含後見之明）",
                                full_gmv:
                                  "全樣本最小變異（用整段資料估計，含後見之明）",
                                roll_hrp: `滾動 HRP（${rollWin} 個月視窗）`,
                                roll_maxsharpe: `滾動最大 Sharpe（${rollWin} 個月視窗）`,
                                roll_gmv: `滾動最小變異（${rollWin} 個月視窗）`,
                              }[dcaWeightSrc]
                            }
                            {dcaWeightSrc.startsWith("roll_") &&
                              dca.series.length > 0 &&
                              `，自 ${dca.series[0].date} 第一個完整視窗開始模擬（單筆投入同日進場）。每月投入依當月底估出的權重買入，再平衡時調回當月權重；選「不再平衡」時滾動權重只影響新投入，單筆投入維持期初權重`}
                            。
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* V09: Rolling Weights */}
                {active === "roll" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Rolling Weights（滾動 {rollWin} 個月估計，用於下個月）
                    </div>
                    {!rolling || !rolling.length ? (
                      <div style={{ color: "#dc2626", fontWeight: 950 }}>
                        資料月數需大於視窗月數（目前共{" "}
                        {derived ? derived.rDates.length : 0} 個月報酬，視窗{" "}
                        {rollWin} 個月），請拉長資料期間或縮短左側「滾動視窗」。
                      </div>
                    ) : (
                      <>
                        <div style={{ marginBottom: 10, maxWidth: 260 }}>
                          <select
                            value={rollMethod}
                            onChange={(e) => setRollMethod(e.target.value)}
                            style={input}
                          >
                            <option value="hrp">HRP</option>
                            <option value="maxsharpe">最大 Sharpe</option>
                            <option value="gmv">最小變異 (GMV)</option>
                          </select>
                        </div>

                        {/* 權重隨時間變化（堆疊面積） */}
                        <div style={{ height: 360 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={rollWeightRows}>
                              <CartesianGrid
                                vertical={false}
                                strokeDasharray="3 3"
                              />
                              <XAxis dataKey="date" minTickGap={30} />
                              <YAxis
                                domain={[0, 1]}
                                tickFormatter={(v) => `${Math.round(v * 100)}%`}
                              />
                              <Tooltip
                                formatter={(v, name) => [
                                  `${(v * 100).toFixed(1)}%`,
                                  name,
                                ]}
                              />
                              <Legend />
                              {displaySymbols.map((sym, i) => (
                                <Area
                                  key={sym}
                                  type="stepAfter"
                                  dataKey={sym}
                                  stackId="w"
                                  stroke={PALETTE[i % PALETTE.length]}
                                  fill={PALETTE[i % PALETTE.length]}
                                  fillOpacity={0.6}
                                />
                              ))}
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>

                        {/* 最新權重（下個月要用的） */}
                        <div style={{ marginTop: 12 }}>
                          <DataTable
                            title={`最新權重（${
                              rolling[rolling.length - 1].date
                            } 估計，用於下個月）`}
                            columns={[
                              {
                                key: "symbol",
                                label: "Symbol",
                                align: "left",
                                bold: true,
                              },
                              { key: "hrp", label: "HRP", fmt: (v) => fmt4(v) },
                              {
                                key: "maxsharpe",
                                label: "Max Sharpe",
                                fmt: (v) => fmt4(v),
                              },
                              { key: "gmv", label: "GMV", fmt: (v) => fmt4(v) },
                            ]}
                            rows={displaySymbols.map((sym, j) => {
                              const last = rolling[rolling.length - 1];
                              return {
                                __id: sym,
                                symbol: sym,
                                hrp: last.hrp[j],
                                maxsharpe: last.maxsharpe[j],
                                gmv: last.gmv[j],
                              };
                            })}
                            pageSizeDefault={10}
                          />
                        </div>

                        {/* 滾動權重回測 */}
                        {rollBacktest && (
                          <>
                            <div
                              style={{ fontWeight: 950, margin: "14px 0 8px" }}
                            >
                              滾動權重回測（每月調回目標權重，起始 = 1）
                            </div>
                            <div style={{ height: 320 }}>
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={rollBacktest.nav}>
                                  <CartesianGrid
                                    vertical={false}
                                    strokeDasharray="3 3"
                                  />
                                  <XAxis dataKey="date" minTickGap={30} />
                                  <YAxis
                                    width={60}
                                    tickFormatter={(v) => v.toFixed(2)}
                                  />
                                  <Tooltip
                                    formatter={(v, name) => [fmt3(v), name]}
                                  />
                                  <Legend />
                                  {rollBacktest.names.map((name, i) => (
                                    <Line
                                      key={name}
                                      type="monotone"
                                      dataKey={name}
                                      dot={false}
                                      strokeWidth={2}
                                      stroke={PALETTE[i % PALETTE.length]}
                                      strokeDasharray={
                                        i === 3 ? "6 4" : undefined
                                      }
                                    />
                                  ))}
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                            <div style={{ marginTop: 12 }}>
                              <DataTable
                                title="Rolling Backtest Stats"
                                columns={[
                                  {
                                    key: "Strategy",
                                    label: "Strategy",
                                    align: "left",
                                    bold: true,
                                  },
                                  {
                                    key: "Ann.Return",
                                    label: "Ann.Return",
                                    fmt: (v) => fmt4(v),
                                  },
                                  {
                                    key: "Ann.SD",
                                    label: "Ann.SD",
                                    fmt: (v) => fmt4(v),
                                  },
                                  {
                                    key: "Sharpe",
                                    label: "Sharpe",
                                    fmt: (v) => fmt4(v),
                                  },
                                  {
                                    key: "MDD(%)",
                                    label: "MDD(%)",
                                    fmt: (v) => fmt2(v),
                                  },
                                ]}
                                rows={rollBacktest.stats}
                                pageSizeDefault={10}
                              />
                            </div>
                          </>
                        )}

                        {/* 權重歷史 */}
                        <div style={{ marginTop: 12 }}>
                          <DataTable
                            title="權重歷史（估計月底 → 用於下個月）"
                            columns={[
                              {
                                key: "date",
                                label: "Date",
                                align: "left",
                                bold: true,
                              },
                              ...displaySymbols.map((sym) => ({
                                key: sym,
                                label: sym,
                                fmt: (v) => fmt4(v),
                              })),
                            ]}
                            rows={rollWeightRows}
                            pageSizeDefault={10}
                          />
                        </div>

                        <div
                          style={{
                            marginTop: 10,
                            fontSize: 12,
                            color: "#a3a3a3",
                          }}
                        >
                          每個月底只用「該月底往回 {rollWin}{" "}
                          個月」的月報酬估權重（不含未來資料），持有到下個月底。
                          最大 Sharpe 用年化 μ、Σ 求精確解（不可放空、權重和 =
                          1），與全樣本分頁「90
                          點效率前緣取最高點」相近但不完全相同；
                          視窗內所有資產年化報酬都低於無風險利率時沒有切點，沿用上個月權重
                          {rolling.some((r) => r.fallback) &&
                            `（本期間有 ${
                              rolling.filter((r) => r.fallback).length
                            } 個月沿用）`}
                          。回測績效以月資料計算，不計交易成本與稅。
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Annualized */}
                {active === "ann" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Annualized Table
                    </div>
                    <DataTable
                      title="Annualized Returns Table"
                      columns={[
                        {
                          key: "Symbol",
                          label: "Symbol",
                          align: "left",
                          bold: true,
                        },
                        {
                          key: "Ann.Return",
                          label: "Ann.Return",
                          fmt: (v) => fmt4(v),
                        },
                        {
                          key: "Ann.SD",
                          label: "Ann.SD",
                          fmt: (v) => fmt4(v),
                        },
                        {
                          key: "Sharpe",
                          label: "Sharpe",
                          fmt: (v) => fmt4(v),
                        },
                        {
                          key: "MDD(%)",
                          label: "MDD(%)",
                          fmt: (v) => fmt2(v),
                        },
                      ]}
                      rows={statsTable}
                      pageSizeDefault={10}
                    />

                    <div
                      style={{
                        marginTop: 14,
                        fontWeight: 950,
                        marginBottom: 8,
                      }}
                    >
                      Price Performance (Clean View)
                    </div>

                    {/* ✅主圖：顯示 Brush 選到的範圍 */}
                    <div style={{ height: 360 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={pricePlotDataZoom}>
                          <XAxis dataKey="date" minTickGap={30} />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          {displaySymbols.map((sym, i) => (
                            <Line
                              key={sym}
                              type="monotone"
                              dataKey={sym}
                              dot={false}
                              strokeWidth={2}
                              stroke={PALETTE[i % PALETTE.length]}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* ✅縮圖：拖曳做局部放大 */}
                    <div
                      style={{
                        marginTop: 10,
                        fontSize: 12,
                        color: "#a3a3a3",
                        fontWeight: 900,
                      }}
                    >
                      局部放大（拖曳下面選取範圍）
                    </div>
                    <div style={{ height: 110 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={pricePlotData || []}>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                          />
                          <XAxis dataKey="date" hide />
                          <YAxis hide />
                          {displaySymbols.map((sym, i) => (
                            <Line
                              key={sym}
                              type="monotone"
                              dataKey={sym}
                              dot={false}
                              strokeWidth={1.5}
                              stroke={PALETTE[i % PALETTE.length]}
                            />
                          ))}
                          <Brush
                            dataKey="date"
                            height={22}
                            travellerWidth={10}
                            startIndex={annBrush.startIndex}
                            endIndex={annBrush.endIndex}
                            onChange={(r) => r && setAnnBrush(r)}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}

                {/* Seasonality + AI */}
                {active === "sea" && (
                  <>
                    <div style={{ fontWeight: 950, marginBottom: 8 }}>
                      Monthly Returns & Max Drawdown (%)
                    </div>

                    {!seasonality ? (
                      <div style={{ color: "#a3a3a3" }}>
                        請先抓資料，並選擇一個 Symbol。
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            overflowX: "auto",
                            border: "1px solid #404040",
                            borderRadius: 12,
                          }}
                        >
                          <table
                            style={{
                              width: "100%",
                              borderCollapse: "collapse",
                              minWidth: 1040,
                            }}
                          >
                            <thead>
                              <tr>
                                <th
                                  style={{
                                    padding: 10,
                                    borderBottom: "1px solid #404040",
                                    textAlign: "left",
                                  }}
                                >
                                  Year
                                </th>
                                {seasonality.months.map((m) => (
                                  <th
                                    key={m}
                                    style={{
                                      padding: 10,
                                      borderBottom: "1px solid #404040",
                                      textAlign: "right",
                                    }}
                                  >
                                    {m}
                                  </th>
                                ))}
                                <th
                                  style={{
                                    padding: 10,
                                    borderBottom: "1px solid #404040",
                                    textAlign: "right",
                                  }}
                                >
                                  Ann
                                </th>
                                <th
                                  style={{
                                    padding: 10,
                                    borderBottom: "1px solid #404040",
                                    textAlign: "right",
                                  }}
                                >
                                  MDD (Daily)
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {seasonality.years.map((y) => (
                                <tr key={y}>
                                  <td
                                    style={{
                                      padding: 10,
                                      borderBottom: "1px solid #404040",
                                      fontWeight: 950,
                                    }}
                                  >
                                    {y}
                                  </td>
                                  {seasonality.months.map((m) => {
                                    const v = seasonality.table[y][m];
                                    const isMTD =
                                      seasonality.mtd &&
                                      seasonality.mtd.year === y &&
                                      seasonality.mtd.month === m;
                                    return (
                                      <td
                                        key={m}
                                        title={
                                          isMTD
                                            ? `MTD（至 ${seasonality.mtd.date}），不計入 Avg`
                                            : undefined
                                        }
                                        style={{
                                          padding: 10,
                                          borderBottom: "1px solid #404040",
                                          textAlign: "right",
                                          background: cellBg(v),
                                          color: Number.isFinite(v)
                                            ? "#f8fafc"
                                            : "#9ca3af",
                                          fontStyle: isMTD
                                            ? "italic"
                                            : undefined,
                                          outline: isMTD
                                            ? "1px dashed #9ca3af"
                                            : undefined,
                                          outlineOffset: -3,
                                        }}
                                      >
                                        {Number.isFinite(v)
                                          ? v.toFixed(2)
                                          : "—"}
                                        {isMTD && (
                                          <div
                                            style={{
                                              fontSize: 10,
                                              color: "#e2e8f0",
                                              fontStyle: "normal",
                                            }}
                                          >
                                            MTD
                                          </div>
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td
                                    style={{
                                      padding: 10,
                                      borderBottom: "1px solid #404040",
                                      textAlign: "right",
                                      fontWeight: 950,
                                    }}
                                  >
                                    {seasonality.table[y]["ANN"].toFixed(2)}
                                  </td>
                                  <td
                                    style={{
                                      padding: 10,
                                      borderBottom: "1px solid #404040",
                                      textAlign: "right",
                                      background: "#66451e",
                                      color: "#fef3c7",
                                      fontWeight: 950,
                                    }}
                                  >
                                    {seasonality.table[y]["MDD"].toFixed(2)}
                                  </td>
                                </tr>
                              ))}

                              <tr>
                                <td style={{ padding: 10, fontWeight: 950 }}>
                                  Avg
                                </td>
                                {seasonality.months.map((m) => (
                                  <td
                                    key={m}
                                    style={{
                                      padding: 10,
                                      textAlign: "right",
                                      fontWeight: 950,
                                    }}
                                  >
                                    {seasonality.avg[m].toFixed(2)}
                                  </td>
                                ))}
                                <td
                                  style={{
                                    padding: 10,
                                    textAlign: "right",
                                    fontWeight: 950,
                                  }}
                                >
                                  {seasonality.avg["ANN"].toFixed(2)}
                                </td>
                                <td
                                  style={{
                                    padding: 10,
                                    textAlign: "right",
                                    fontWeight: 950,
                                  }}
                                >
                                  {seasonality.avg["MDD"].toFixed(2)}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {false && (<>
                        <button
                          onClick={runAI}
                          disabled={aiLoading}
                          style={{
                            marginTop: 14,
                            width: "100%",
                            padding: "12px 14px",
                            borderRadius: 14,
                            border: "1px solid #f59e0b",
                            background: aiLoading ? "#fde68a" : "#f59e0b",
                            color: "#111827",
                            cursor: aiLoading ? "not-allowed" : "pointer",
                            fontWeight: 950,
                            fontSize: 16,
                          }}
                        >
                          {aiLoading ? "AI 分析中..." : "取得 AI 投資建議分析"}
                        </button>

                        <div
                          style={{
                            marginTop: 14,
                            border: "2px solid #f97316",
                            padding: 14,
                            borderRadius: 12,
                            background: "#242428",
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 950,
                              color: "#f97316",
                              marginBottom: 8,
                            }}
                          >
                            Gemini AI Analysis Report
                          </div>
                          <div
                            style={{
                              whiteSpace: "pre-wrap",
                              lineHeight: 1.55,
                            }}
                          >
                            {aiOut}
                          </div>
                        </div>
                        </>)}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
