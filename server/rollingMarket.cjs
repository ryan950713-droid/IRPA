"use strict";
// IRPA monthly adjusted close & FX on a shared base currency.
// No fabricated months or cross-gap single-month returns.
const YahooFinance = require("yahoo-finance2").default;
const yahoo = new YahooFinance();
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const monthOf = (d) => d.slice(0, 7);
const monthEndISO = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const nextMonth = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};
function monthsBetween(start, end) {
  const months = [];
  for (let ym = start; ym <= end; ym = nextMonth(ym)) months.push(ym);
  return months;
}
function byMonthLast(quotes, useAdjusted) {
  const result = new Map();
  for (const q of quotes || []) {
    if (!q?.date) continue;
    const date = iso(q.date);
    const price = useAdjusted ? (q.adjclose ?? q.close) : q.close;
    if (!Number.isFinite(price) || price <= 0) continue;
    const ym = monthOf(date);
    const previous = result.get(ym);
    if (!previous || date > previous.date) result.set(ym, { date, price });
  }
  return result;
}
async function chart(symbol, startDate, endDate) {
  const result = await yahoo.chart(symbol, {
    period1: startDate,
    period2: endDate, // Yahoo period2 is exclusive
    interval: "1d",
  });
  assert(Array.isArray(result?.quotes) && result.quotes.length, `${symbol} 無歷史日行情`);
  return result;
}
async function fxMonthly(from, to, startDate, endDate) {
  if (from === to) return { rates: null, pair: "1", invert: false };
  const direct = `${from}${to}=X`;
  const reverse = `${to}${from}=X`;
  try {
    const r = await chart(direct, startDate, endDate);
    const rates = byMonthLast(r.quotes, false);
    if (rates.size) return { rates, pair: direct, invert: false };
  } catch (_) { /* fall back to inverse only */ }
  try {
    const r = await chart(reverse, startDate, endDate);
    const rates = byMonthLast(r.quotes, false);
    if (rates.size) return { rates, pair: reverse, invert: true };
  } catch (_) { /* report both pairs below */ }
  throw new Error(`無法取得 ${from}→${to} 的 Yahoo 歷史匯率（${direct} / ${reverse}）`);
}
function summarizeAsset(asset) {
  const keys = [...asset.stock.keys()].sort();
  const fxKeys = asset.fx.rates ? [...asset.fx.rates.keys()].sort() : [];
  return {
    symbol: asset.symbol,
    currency: asset.currency,
    fxPair: asset.fx.pair,
    stockMonths: keys.length,
    stockFirstMonth: keys[0] ?? null,
    stockLastMonth: keys.at(-1) ?? null,
    fxMonths: asset.fx.rates ? fxKeys.length : null,
    fxFirstMonth: fxKeys[0] ?? null,
    fxLastMonth: fxKeys.at(-1) ?? null,
  };
}
function buildConsecutiveBlocks(prices) {
  const blocks = [];
  if (!prices.length) return blocks;
  let start = 0;
  for (let i = 1; i <= prices.length; i++) {
    if (i === prices.length || prices[i].month !== nextMonth(prices[i - 1].month)) {
      const segment = prices.slice(start, i);
      blocks.push({ firstMonth: segment[0].month, lastMonth: segment.at(-1).month,
        priceMonths: segment.length, returnMonths: Math.max(0, segment.length - 1),
        startIndex: start, endIndex: i });
      start = i;
    }
  }
  return blocks;
}
async function loadRollingMonthly({ symbols, startDate, endDate, baseCurrency = "TWD" }) {
  assert(Array.isArray(symbols) && symbols.length >= 2 && symbols.length <= 15,
    "滾動回測需要 2～15 檔資產");
  assert(new Set(symbols).size === symbols.length, "資產代號不可重複");
  assert(/^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && startDate < endDate,
    "日期範圍不正確");
  const base = String(baseCurrency).toUpperCase();
  assert(["TWD", "USD", "JPY", "EUR", "GBP"].includes(base), "不支援的基準幣別");
  const today = iso(new Date());
  const cappedEnd = endDate > today ? today : endDate;
  const period2 = iso(new Date(Date.parse(cappedEnd + "T00:00:00Z") + 86400000));
  const begin = iso(new Date(Date.parse(startDate + "T00:00:00Z") - 14 * 86400000));
  const assets = [];
  for (const symbol of symbols) {
    const response = await chart(symbol, begin, period2);
    const currency = String(response.meta?.currency || "").toUpperCase();
    assert(currency, `${symbol} 的原始計價幣別未知，已停止計算以避免錯誤換匯`);
    const stock = byMonthLast(response.quotes, true);
    const fx = await fxMonthly(currency, base, begin, period2);
    assets.push({ symbol, currency, fxPair: fx.pair, stock, fx });
  }

  // The requested period may begin in the middle of a month. As before,
  // the first eligible month is the first calendar month whose end is on/after startDate.
  // Partial final calendar months are excluded.
  const firstYm = monthOf(startDate);
  const lastYm = monthOf(cappedEnd);
  const requestedMonths = monthsBetween(firstYm, lastYm)
    .filter((ym) => monthEndISO(ym) >= startDate && monthEndISO(ym) <= cappedEnd);
  const missingMonths = [];
  const prices = [];
  for (const ym of requestedMonths) {
    const values = [];
    const missing = [];
    for (const a of assets) {
      const stock = a.stock.get(ym);
      if (!stock || !(stock.price > 0)) {
        missing.push({ symbol: a.symbol, type: "stock", reason: "該月沒有有效調整收盤價" });
        continue;
      }
      let rate = 1;
      if (a.fx.rates) {
        // Use the last real FX observation within the SAME calendar month.
        // Do not reject legitimate market holidays simply for being >8 days from month end.
        const fxItem = a.fx.rates.get(ym);
        if (!fxItem || !(fxItem.price > 0)) {
          missing.push({ symbol: a.symbol, type: "fx", pair: a.fx.pair,
            reason: "該月沒有有效匯率（不跨月填補）" });
          continue;
        }
        rate = a.fx.invert ? 1 / fxItem.price : fxItem.price;
      }
      values.push(stock.price * rate);
    }
    if (missing.length) missingMonths.push({ month: ym, missing });
    else if (values.length === assets.length) {
      prices.push({ month: ym, date: monthEndISO(ym), values });
    }
  }

  const blocks = buildConsecutiveBlocks(prices);
  const selected = blocks.at(-1); // preserve last contiguous run, but make lost history explicit
  const summary = {
    requestedStartDate: startDate, requestedEndDate: endDate,
    lastCompleteCalendarMonth: requestedMonths.at(-1) ?? null,
    requestedCompleteMonths: requestedMonths.length,
    usablePriceMonthsBeforeTrimming: prices.length,
    missingMonthCount: missingMonths.length,
    missingMonths,
    blocks: blocks.map(({ firstMonth, lastMonth, priceMonths, returnMonths }) =>
      ({ firstMonth, lastMonth, priceMonths, returnMonths })),
    selectedBlock: selected ? {
      firstMonth: selected.firstMonth, lastMonth: selected.lastMonth,
      priceMonths: selected.priceMonths, returnMonths: selected.returnMonths,
    } : null,
    discardedPriceMonths: selected ? prices.length - selected.priceMonths : prices.length,
    assets: assets.map(summarizeAsset),
  };
  console.log("[IRPA monthly data diagnostics]", JSON.stringify(summary, null, 2));
  assert(prices.length >= 5, `共同完整月份不足：只有 ${prices.length} 個月，請檢查後端資料診斷`);
  assert(selected && selected.returnMonths >= 4,
    `最近一段連續共同月份不足：${selected?.returnMonths ?? 0} 筆月報酬，請檢查後端資料診斷`);

  const selectedPrices = prices.slice(selected.startIndex, selected.endIndex);
  const dates = [];
  const monthlyReturns = [];
  for (let i = 1; i < selectedPrices.length; i++) {
    const previous = selectedPrices[i - 1];
    const current = selectedPrices[i];
    assert(current.month === nextMonth(previous.month), "內部錯誤：不可跨越缺月計算單月報酬");
    dates.push(current.date);
    monthlyReturns.push(current.values.map((price, j) => price / previous.values[j] - 1));
  }
  return {
    symbols, dates, monthlyReturns,
    meta: {
      baseCurrency: base,
      source: "Yahoo Finance2",
      assetCurrencies: assets.map(a => ({ symbol: a.symbol, currency: a.currency, fxPair: a.fxPair })),
      firstMonth: prices[0].month,
      lastMonth: prices.at(-1).month,
      commonReturnMonths: monthlyReturns.length,
      diagnostics: summary,
      note: "各資產及匯率使用同一月份最後有效報價；未跨月填補；只用最近連續共同月份進行 Rolling。請檢查 diagnostics 中被排除的月份；不計交易成本。",
    },
  };
}
module.exports = { loadRollingMonthly };
