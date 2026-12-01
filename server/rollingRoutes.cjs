"use strict";

const express = require("express");
const { loadRollingMonthly } = require("./rollingMarket.cjs");
const { calculateRollingPortfolio } = require("./rollingEngine.cjs");
const { simulateCashflows } = require("./cashflowEngine.cjs");
const { loadDailyPrices } = require("./dailyMarket.cjs");
const { simulateDailyDrawdown } = require("./dailyDrawdownEngine.cjs");
const { personalizedRolling, personalDaily } = require("./personalRolling.cjs");

const router = express.Router();

router.post("/real", async (req, res) => {
  try {
    const body = req.body || {};
    const windowMonths = Number(body.windowMonths ?? 12);
    const riskFreeRate = Number(body.riskFreeRate ?? 0.03);
    const maxWeight = Number(body.maxWeight ?? 1);
    const budget = Number(body.budget ?? 1000000);

    if (!Number.isInteger(windowMonths) || windowMonths < 3 || windowMonths > 120) {
      throw new Error("滾動視窗須介於 3～120 個月");
    }
    if (!Number.isFinite(riskFreeRate) || riskFreeRate < -0.2 || riskFreeRate > 1) {
      throw new Error("無風險利率不正確");
    }
    if (!Number.isFinite(maxWeight) || maxWeight <= 0 || maxWeight > 1) {
      throw new Error("單檔上限無效");
    }
    if (!Number.isFinite(budget) || budget <= 0) {
      throw new Error("模擬預算必須大於 0");
    }

    // Reject invalid requests rather than letting the downstream cash-flow
    // engine throw an error that gives no explanation of the sample size.
    const requestedDcaMonths = Number(body.dcaMonths ?? 12);
    if (!Number.isInteger(requestedDcaMonths) || requestedDcaMonths < 1) {
      throw new Error("DCA 分批投入月數必須為正整數");
    }

    const market = await loadRollingMonthly({
      symbols: body.symbols,
      startDate: body.startDate,
      endDate: body.endDate,
      baseCurrency: body.baseCurrency || "TWD",
    });
    const results = calculateRollingPortfolio({
      symbols: market.symbols,
      dates: market.dates,
      monthlyReturns: market.monthlyReturns,
      windowMonths,
      riskFreeRate,
      maxWeight,
    });

    const availableMonths = Array.isArray(results.records) ? results.records.length : 0;
    if (availableMonths < 1) {
      throw new Error("沒有可用的樣本外月份，請延長研究期間或縮短 Rolling 視窗");
    }

    // An investment installment needs a real out-of-sample holding month.
    // Apply the same effective count to ordinary, personalized and daily
    // simulations so the comparison remains consistent.
    const dcaMonths = Math.min(requestedDcaMonths, availableMonths);
    const cashflow = simulateCashflows({
      dates: market.dates,
      monthlyReturns: market.monthlyReturns,
      records: results.records,
      budget,
      dcaMonths,
      riskFreeRate,
    });

    let personal = null;
    if (body.personal) {
      const cfg = body.personal;
      personal = personalizedRolling({
        dates: market.dates,
        monthlyReturns: market.monthlyReturns,
        records: results.records,
        windowMonths,
        riskFreeRate,
        maxWeight,
        personal: {
          A: cfg.boundary === true ? null : Number(cfg.A),
          boundary: cfg.boundary === true,
          volatilityLimit: Number(cfg.volatilityLimit),
        },
        budget,
        dcaMonths,
      });
    }

    let daily = null;
    if (body.includeDailyMDD === true) {
      const quotes = await loadDailyPrices({
        symbols: market.symbols,
        baseCurrency: market.meta.baseCurrency,
        records: results.records,
      });
      daily = simulateDailyDrawdown({
        dailyPrices: quotes.dailyPrices,
        records: results.records,
        budget,
        dcaMonths,
      });
      daily.meta = { ...daily.meta, ...quotes.meta };

      if (personal) {
        personal.daily = personalDaily({
          dailyPrices: quotes.dailyPrices,
          records: personal.records.map((r) => ({
            estimateDate: r.estimateDate,
            holdDate: r.holdDate,
            personal: r,
          })),
          budget,
          dcaMonths,
        });
      }
    }

    // The data contract is additive: existing front-end fields are preserved.
    // Also expose the requested installment count so a shorter test is never
    // presented as the user's originally requested 12-month DCA.
    const dcaAdjustment = {
      requestedDcaMonths,
      effectiveDcaMonths: dcaMonths,
      availableBacktestMonths: availableMonths,
      wasAdjusted: dcaMonths !== requestedDcaMonths,
    };

    res.json({
      success: true,
      market: market.meta,
      data: {
        ...results,
        cashflow,
        ...((daily !== null) ? { daily } : {}),
        ...((personal !== null) ? { personal } : {}),
        dcaAdjustment,
      },
    });
  } catch (error) {
    console.error("Rolling API:", error);
    res.status(400).json({ success: false, error: error.message });
  }
});

module.exports = router;
