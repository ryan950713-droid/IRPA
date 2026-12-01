
const YahooFinance = require("yahoo-finance2").default;

const yahooFinance = new YahooFinance();

async function testYahoo() {
  const symbols = ["2317.TW", "2330.TW"];

  for (const symbol of symbols) {
    try {
      console.log(`\n正在取得 ${symbol} 歷史行情...`);

      const result = await yahooFinance.chart(symbol, {
        period1: "2026-10-01",
        period2: "2026-10-27",
        interval: "1d"
      });

      const prices = result.quotes
        .filter((item) => Number.isFinite(item.close))
        .map((item) => ({
          date: item.date.toISOString().slice(0, 10),
          close: item.close,
          adjustedClose: item.adjclose ?? null
        }));

      console.log("股票代號：", symbol);
      console.log("交易幣別：", result.meta.currency);
      console.log("取得交易日數：", prices.length);
      console.table(prices.slice(-5));

    } catch (error) {
      console.error(`${symbol} 抓取失敗：`, error.message);
    }
  }
}

testYahoo();
