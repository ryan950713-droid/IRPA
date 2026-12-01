
const demoModel = {
  assetA: {
    name: "資產 A",
    expectedReturn: 0.08,
    volatility: 0.12
  },
  assetB: {
    name: "資產 B",
    expectedReturn: 0.14,
    volatility: 0.25
  },
  correlation: 0.25,
  riskFreeRate: 0.03
};

function calculatePortfolio(model, weightB) {
  const weightA = 1 - weightB;
  const a = model.assetA;
  const b = model.assetB;

  const expectedReturn =
    weightA * a.expectedReturn +
    weightB * b.expectedReturn;

  const variance =
    weightA ** 2 * a.volatility ** 2 +
    weightB ** 2 * b.volatility ** 2 +
    2 * weightA * weightB *
    a.volatility * b.volatility *
    model.correlation;

  const risk = Math.sqrt(Math.max(0, variance));

  return {
    weightA,
    weightB,
    expectedReturn,
    risk,
    sharpe: risk > 0
      ? (expectedReturn - model.riskFreeRate) / risk
      : null
  };
}

function validateModel(model) {
  if (!model || typeof model !== "object") {
    throw new Error("缺少投資組合參數");
  }

  const fields = [
    model.assetA?.expectedReturn,
    model.assetA?.volatility,
    model.assetB?.expectedReturn,
    model.assetB?.volatility,
    model.correlation,
    model.riskFreeRate
  ];

  if (!fields.every(
    (value) => typeof value === "number" &&
    Number.isFinite(value)
  )) {
    throw new Error("所有參數必須是有效數字");
  }

  if (
    model.assetA.expectedReturn < -1 ||
    model.assetA.expectedReturn > 1 ||
    model.assetB.expectedReturn < -1 ||
    model.assetB.expectedReturn > 1
  ) {
    throw new Error("預期報酬率須介於 -100% 至 100%");
  }

  if (
    model.assetA.volatility <= 0 ||
    model.assetA.volatility > 1 ||
    model.assetB.volatility <= 0 ||
    model.assetB.volatility > 1
  ) {
    throw new Error("波動率須大於 0% 且不超過 100%");
  }

  if (
    model.correlation < -1 ||
    model.correlation > 1
  ) {
    throw new Error("相關係數須介於 -1 至 1");
  }

  if (
    model.riskFreeRate < -0.1 ||
    model.riskFreeRate > 0.3
  ) {
    throw new Error("無風險利率須介於 -10% 至 30%");
  }
}

function calculatePortfolioFromInputs(model) {
  validateModel(model);

  const portfolios = [];
  for (let i = 0; i <= 1000; i++) {
    portfolios.push(
      calculatePortfolio(model, i / 1000)
    );
  }

  const gmv = portfolios.reduce(
    (best, item) =>
      item.risk < best.risk ? item : best
  );

  const validTangency = portfolios.filter(
    (item) =>
      item.sharpe !== null &&
      item.expectedReturn > model.riskFreeRate
  );

  const tangency = validTangency.length
    ? validTangency.reduce(
        (best, item) =>
          item.sharpe > best.sharpe ? item : best
      )
    : null;

  // 若 A 的預期報酬高於 B，效率前緣在 GMV 另一側
  const assetBHasHigherReturn =
    model.assetB.expectedReturn >=
    model.assetA.expectedReturn;

  const frontier = portfolios.filter(
    (item) =>
      assetBHasHigherReturn
        ? item.weightB >= gmv.weightB
        : item.weightB <= gmv.weightB
  );

  // 依風險由小到大排列，供前端畫圖
  frontier.sort((a, b) => a.risk - b.risk);

  const cal = [];

  if (tangency) {
    for (let i = 0; i <= 140; i++) {
      const weightP = i / 100;

      cal.push({
        risk: weightP * tangency.risk,
        expectedReturn:
          model.riskFreeRate +
          weightP *
          (tangency.expectedReturn - model.riskFreeRate)
      });
    }
  }

  return {
    model,
    frontier,
    gmv,
    tangency,
    cal
  };
}

function calculateDemoPortfolio() {
  return calculatePortfolioFromInputs(demoModel);
}

module.exports = {
  calculateDemoPortfolio,
  calculatePortfolioFromInputs
};
