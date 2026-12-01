require("dotenv").config();
const { analyzeMarket } = require("./marketData.cjs");
const express = require("express");
const { calculateHRP } = require("./hrpEngine.cjs");
const {
  calculateDemoPortfolio,
  calculatePortfolioFromInputs
} = require("./portfolioEngine.cjs");
const {
  calculateMultiPortfolio
} = require("./multiPortfolioEngine.cjs");
const app = express();
const PORT = 3001;
app.use(express.json({ limit: "20kb" }));

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "IRPA 後端運作正常"
  });
});

app.post("/api/assessment", (req, res) => {
  const answers = req.body?.answers;


  if (!answers || typeof answers !== "object"
      || Array.isArray(answers)) {
    return res.status(400).json({
      success: false,
      error: "缺少測驗答案"
    });
  }


  const allowed = {
    1: ["A", "B"],
    3: ["A", "B"],
    4: ["A", "B", "C", "D"],
    5: ["A", "B", "C", "D"],
    6: ["A", "B", "C", "D"],
    7: ["A", "B", "C", "D"],
    8: ["A", "B", "C", "D"],
    9: ["A", "B", "C", "D"],
    10: ["A", "B", "C", "D"]
  };

  for (const [id, options] of Object.entries(allowed)) {
    if (!options.includes(answers[id])) {
      return res.status(400).json({
        success: false,
        error: `第 ${id} 題答案無效`
      });
    }
  }

  const ce = answers[2];

  if (
    typeof ce !== "number" ||
    !Number.isFinite(ce) ||
    ce < 0 ||
    ce > 200 ||
    ce % 5 !== 0
  ) {
    return res.status(400).json({
      success: false,
      error: "第 2 題 CE 金額無效"
    });
  }

  const expectedValue = 0.5 * 200 + 0.5 * 0;


  const riskPremium = expectedValue - ce;

  let riskAttitude = "此賭局下呈現風險中立的評價";

  if (riskPremium > 0) {
    riskAttitude = "此賭局下呈現風險趨避傾向";
  } else if (riskPremium < 0) {
    riskAttitude = "此賭局下呈現風險愛好傾向";
  }


  const inconsistent =
    (answers[1] === "A" && ce > expectedValue) ||
    (answers[1] === "B" && ce < expectedValue);

  res.json({
    success: true,
    result: {
      expectedValue,
      ce,
      riskPremium,
      riskAttitude,
      inconsistent
    }
  });
});
app.get("/api/portfolio/demo", (req, res) => {
  try {
    const result = calculateDemoPortfolio();

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    console.error("Portfolio calculation error:", error);

    res.status(500).json({
      success: false,
      error: "投資組合計算失敗"
    });
  }
});



app.post("/api/portfolio/real", async (req, res) => {
  try {
   const {
  symbols,
  startDate,
  endDate,
  riskFreeRate = 0.03,
  baseCurrency = "TWD",
  maxWeight = 1
} = req.body;


    const market = await analyzeMarket(
      symbols,
      startDate,
      endDate,
      baseCurrency
    );


    const portfolio = calculateMultiPortfolio({
   assets: market.assets,
   covariance: market.covariance,
   riskFreeRate: Number(riskFreeRate),
     maxWeight: Number(maxWeight)
});
    portfolio.hrp = calculateHRP(
      market.assets,
      market.covariance,
      Number(riskFreeRate)
    );

    // 4. 將全部結果傳給 React
    res.json({
      success: true,
      market,
      data: portfolio
    });

  } catch (error) {
    console.error("Real Portfolio API:", error);

    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});
app.use("/api/rolling", require("./rollingRoutes.cjs"));




app.use("/api/research/market", require("./researchMarketRoutes.cjs"));
app.use("/api/ai", require("./geminiRoutes.cjs"));
app.listen(PORT, "127.0.0.1", () => {
  console.log(`IRPA API: http://localhost:${PORT}`);
});
