
const YahooFinance = require("yahoo-finance2").default;
const yahoo = new YahooFinance();

const DAY = 86400000;
const YEAR = 252;

function mean(values) {
  return values.reduce((sum, v) => sum + v, 0) /
    values.length;
}

function covarianceOf(a, b) {
  const ma = mean(a);
  const mb = mean(b);
  let total = 0;

  for (let i = 0; i < a.length; i++) {
    total += (a[i] - ma) * (b[i] - mb);
  }

  return total / (a.length - 1);
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function parseDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new Error("日期格式應為 YYYY-MM-DD");
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (!Number.isFinite(date.getTime()) ||
      iso(date) !== value) {
    throw new Error("日期無效");
  }

  return date;
}

async function getChart(symbol, start, end, type) {
  const result = await yahoo.chart(symbol, {
    period1: start,
    period2: new Date(end.getTime() + DAY),
    interval: "1d"
  });

  const values = new Map();

  for (const quote of result.quotes || []) {
    const price = type === "stock"
      ? quote.adjclose
      : quote.close;

    if (
      Number.isFinite(price) &&
      price > 0 &&
      quote.date instanceof Date
    ) {
      values.set(iso(quote.date), price);
    }
  }

  return {
    currency: result.meta?.currency,
    values
  };
}

// 取得「1 單位來源幣別值多少目標幣別」的匯率
async function getFX(from, to, start, end) {
  if (from === to) {
    return {
      pair: "SAME_CURRENCY",
      rates: null
    };
  }

  // 例如 EURUSD=X 表示 1 EUR 可換多少 USD
  const direct = `${from}${to}=X`;
  const inverse = `${to}${from}=X`;

  const fxStart = new Date(start.getTime() - 10 * DAY);
  let lastError = "";

  for (const [pair, inverted] of [
    [direct, false],
    [inverse, true]
  ]) {
    try {
      const data = await getChart(
        pair,
        fxStart,
        end,
        "fx"
      );

      if (data.values.size === 0) {
        throw new Error("無歷史匯率資料");
      }

      const rates = new Map();

      for (const [date, rate] of data.values) {
        rates.set(
          date,
          inverted ? 1 / rate : rate
        );
      }

      return { pair, inverted, rates };

    } catch (error) {
      lastError = error.message;
    }
  }

  throw new Error(
    `無法取得 ${from} → ${to} 的歷史匯率：${lastError}`
  );
}

// 只能使用該交易日或之前的匯率，不用未來匯率補值
function makeRateLookup(rates) {
  const records = [...rates.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, rate]) => ({
      date,
      time: Date.parse(`${date}T00:00:00Z`),
      rate
    }));

  return function rateOn(date) {
    const time = Date.parse(`${date}T00:00:00Z`);

    let left = 0;
    let right = records.length - 1;
    let match = -1;

    while (left <= right) {
      const middle = Math.floor((left + right) / 2);

      if (records[middle].time <= time) {
        match = middle;
        left = middle + 1;
      } else {
        right = middle - 1;
      }
    }

    if (match < 0) return null;

    const age = (time - records[match].time) / DAY;

    // 匯市假日允許短期沿用最近一筆已知匯率
    if (age > 7) return null;

    return records[match].rate;
  };
}

async function analyzeMarket(
  symbols,
  startDate,
  endDate,
  baseCurrency = "TWD"
) {
  if (!Array.isArray(symbols) ||
      symbols.length < 2 ||
      symbols.length > 30) {
    throw new Error("請輸入 2 至 30 檔股票");
  }

  const cleanSymbols = symbols.map(symbol =>
    String(symbol).trim().toUpperCase()
  );

  if (
    cleanSymbols.some(symbol =>
      !/^[A-Z0-9.^=-]{1,30}$/.test(symbol)
    ) ||
    new Set(cleanSymbols).size !== cleanSymbols.length
  ) {
    throw new Error("股票代號無效或重複");
  }

  const base = String(baseCurrency).toUpperCase();

  if (!/^[A-Z]{3}$/.test(base)) {
    throw new Error("基準幣別必須是三碼貨幣代號");
  }

  const start = parseDate(startDate);
  const end = parseDate(endDate);

  if (
    start >= end ||
    end.getTime() > Date.now() ||
    (end - start) / DAY > 365.25 * 15
  ) {
    throw new Error("日期區間無效或超過 15 年");
  }

  const histories = [];
  const fxCache = new Map();

  for (const symbol of cleanSymbols) {
    const stock = await getChart(
      symbol,
      start,
      end,
      "stock"
    );

    const currency = stock.currency?.toUpperCase();

    if (!currency) {
      throw new Error(`${symbol} 缺少計價幣別`);
    }

    if (stock.values.size < 61) {
      throw new Error(
        `${symbol} 有效還原股價不足 61 筆`
      );
    }

    const converted = new Map();
    let fxPair = null;

    if (currency === base) {
      for (const [date, price] of stock.values) {
        if (date >= startDate && date <= endDate) {
          converted.set(date, price);
        }
      }
    } else {
      const cacheKey = `${currency}_${base}`;

      if (!fxCache.has(cacheKey)) {
        fxCache.set(
          cacheKey,
          await getFX(currency, base, start, end)
        );
      }

      const fx = fxCache.get(cacheKey);
      fxPair = fx.pair;

      const rateOn = makeRateLookup(fx.rates);

      for (const [date, price] of stock.values) {
        if (date < startDate || date > endDate) {
          continue;
        }

        const rate = rateOn(date);

        if (rate !== null) {
          converted.set(date, price * rate);
        }
      }
    }

    histories.push({
      symbol,
      currency,
      fxPair,
      prices: converted
    });
  }

  // 不同市場可能有不同休市日
  // 只保留所有股票均有股價的共同日期
  const commonDates = [...histories[0].prices.keys()]
    .filter(date =>
      histories.every(h => h.prices.has(date))
    )
    .sort();

  if (commonDates.length < 61) {
    throw new Error(
      "跨市場共同有效交易日不足 61 筆，" +
      "請增加分析期間或更換股票"
    );
  }

  const dailyReturns = histories.map(history => {
    const prices = commonDates.map(date =>
      history.prices.get(date)
    );

    const returns = [];

    for (let i = 1; i < prices.length; i++) {
      returns.push(
        prices[i] / prices[i - 1] - 1
      );
    }

    return returns;
  });

  const covariance = dailyReturns.map(a =>
    dailyReturns.map(b =>
      covarianceOf(a, b) * YEAR
    )
  );

  const assets = histories.map((history, i) => ({
    name: history.symbol,
    currency: history.currency,
    baseCurrency: base,
    fxPair: history.fxPair,
    expectedReturn: mean(dailyReturns[i]) * YEAR,
    volatility: Math.sqrt(
      Math.max(0, covariance[i][i])
    ),
    observations: dailyReturns[i].length
  }));

  const correlation = covariance.map((row, i) =>
    row.map((value, j) => {
      const denominator =
        assets[i].volatility *
        assets[j].volatility;

      return denominator > 0
        ? Math.max(-1, Math.min(1,
            value / denominator
          ))
        : null;
    })
  );

  return {
    source: "Yahoo Finance",
    baseCurrency: base,
    priceField: "adjclose",
    fxPriceField: "close",
    annualizationFactor: YEAR,
    expectedReturnMethod: "annualized arithmetic mean",
    fxMethod: "historical daily conversion",
    requestedStartDate: startDate,
    requestedEndDate: endDate,
    actualStartDate: commonDates[0],
    actualEndDate: commonDates.at(-1),
    tradingDays: commonDates.length,
    assets,
    correlation,
    covariance
  };
}

module.exports = { analyzeMarket };
