
import { useEffect, useState } from "react";
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts";

const defaultInputs = {
  returnA: "8",
  volatilityA: "12",
  returnB: "14",
  volatilityB: "25",
  correlation: "0.25",
  riskFreeRate: "3"
};

const inputFields = [
  { key: "returnA", label: "資產 A 預期年報酬率 (%)" },
  { key: "volatilityA", label: "資產 A 年化波動率 (%)" },
  { key: "returnB", label: "資產 B 預期年報酬率 (%)" },
  { key: "volatilityB", label: "資產 B 年化波動率 (%)" },
  { key: "correlation", label: "兩資產相關係數 (-1 至 1)" },
  { key: "riskFreeRate", label: "無風險利率 (%)" }
];

function toChartData(items) {
  return items.map((item) => ({
    risk: item.risk * 100,
    expectedReturn: item.expectedReturn * 100
  }));
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

export default function PortfolioApiChart() {
  const [inputs, setInputs] = useState(defaultInputs);
  const [portfolio, setPortfolio] = useState(null);
  const [allocation, setAllocation] = useState(100);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // 首次載入：取得既有的示範資料
  useEffect(() => {
    const controller = new AbortController();

    async function loadDemo() {
      try {
        const response = await fetch(
          "/api/portfolio/demo",
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const json = await response.json();

        if (!json.success) {
          throw new Error("取得示範資料失敗");
        }

        setPortfolio(json.data);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadDemo();

    return () => controller.abort();
  }, []);

  function updateInput(key, value) {
    setInputs((previous) => ({
      ...previous,
      [key]: value
    }));
  }

  async function analyzePortfolio() {
    setLoading(true);
    setError("");

    const values = Object.values(inputs);

    if (values.some((value) => value.trim() === "")) {
      setError("所有欄位都必須填寫");
      setLoading(false);
      return;
    }

    const requestBody = {
      assetA: {
        name: "資產 A",
        expectedReturn: Number(inputs.returnA) / 100,
        volatility: Number(inputs.volatilityA) / 100
      },
      assetB: {
        name: "資產 B",
        expectedReturn: Number(inputs.returnB) / 100,
        volatility: Number(inputs.volatilityB) / 100
      },
      correlation: Number(inputs.correlation),
      riskFreeRate: Number(inputs.riskFreeRate) / 100
    };

    try {
      const response = await fetch(
        "/api/portfolio/analyze",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(requestBody)
        }
      );

      const json = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error || "計算失敗");
      }

      setPortfolio(json.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const tangency = portfolio?.tangency;
  const model = portfolio?.model;

  const weightP = allocation / 100;

  const pointC = tangency && model
    ? {
        risk: weightP * tangency.risk,
        expectedReturn:
          model.riskFreeRate +
          weightP *
          (tangency.expectedReturn - model.riskFreeRate)
      }
    : null;

  const allPoints = portfolio
    ? [
        ...portfolio.frontier,
        ...portfolio.cal,
        portfolio.gmv
      ]
    : [];

  const maxRisk = allPoints.length
    ? Math.ceil(
        Math.max(...allPoints.map((x) => x.risk)) * 100 + 2
      )
    : 30;

  const maxReturn = allPoints.length
    ? Math.ceil(
        Math.max(
          0,
          ...allPoints.map((x) => x.expectedReturn)
        ) * 100 + 2
      )
    : 20;

  const minReturn = allPoints.length
    ? Math.floor(
        Math.min(
          0,
          ...allPoints.map((x) => x.expectedReturn)
        ) * 100 - 2
      )
    : 0;

  const metrics = portfolio
    ? [
        ["GMV 年化風險", formatPercent(portfolio.gmv.risk)],
        ["GMV 預期報酬", formatPercent(portfolio.gmv.expectedReturn)],
        [
          "P Sharpe Ratio",
          tangency ? tangency.sharpe.toFixed(3) : "無適用切點"
        ],
        [
          "P 預期報酬",
          tangency ? formatPercent(tangency.expectedReturn) : "—"
        ],
        [
          "C 預期報酬",
          pointC ? formatPercent(pointC.expectedReturn) : "—"
        ],
        [
          "C 年化風險",
          pointC ? formatPercent(pointC.risk) : "—"
        ]
      ]
    : [];

  return (
    <div style={{
      background: "#0b1220",
      color: "#f8fafc",
      padding: 24,
      borderRadius: 16,
      boxSizing: "border-box"
    }}>
      <h2>最適投資組合分析</h2>

      <p style={{ color: "#94a3b8" }}>
        自訂兩資產參數，由 Express 後端計算。
        目前為假設數據，尚未連接真實行情。
      </p>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
        gap: 14,
        marginTop: 24
      }}>
        {inputFields.map((field) => (
          <label
            key={field.key}
            style={{ display: "grid", gap: 6 }}
          >
            <span style={{ fontSize: 13, color: "#cbd5e1" }}>
              {field.label}
            </span>

            <input
              type="number"
              step="any"
              value={inputs[field.key]}
              onChange={(e) =>
                updateInput(field.key, e.target.value)
              }
              style={{
                padding: 12,
                background: "#1e293b",
                color: "#fff",
                border: "1px solid #475569",
                borderRadius: 8,
                width: "100%",
                boxSizing: "border-box"
              }}
            />
          </label>
        ))}
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={analyzePortfolio}
        style={{
          marginTop: 20,
          padding: "12px 24px",
          background: "#2563eb",
          color: "#fff",
          border: "none",
          borderRadius: 8,
          cursor: loading ? "wait" : "pointer"
        }}
      >
        {loading ? "計算中..." : "重新計算效率前緣"}
      </button>

      {error && (
        <p style={{ color: "#f87171" }}>
          計算錯誤：{error}
        </p>
      )}

      {portfolio && (
        <>
          <div style={{
            height: 450,
            width: "100%",
            marginTop: 24
          }}>
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{
                top: 30,
                right: 25,
                bottom: 35,
                left: 15
              }}>
                <CartesianGrid stroke="#334155" />

                <XAxis
                  type="number"
                  dataKey="risk"
                  name="年化風險"
                  unit="%"
                  domain={[0, maxRisk]}
                  tick={{ fill: "#cbd5e1" }}
                  label={{
                    value: "年化波動率 (%)",
                    position: "insideBottom",
                    offset: -20,
                    fill: "#cbd5e1"
                  }}
                />

                <YAxis
                  type="number"
                  dataKey="expectedReturn"
                  name="預期年報酬率"
                  unit="%"
                  domain={[minReturn, maxReturn]}
                  tick={{ fill: "#cbd5e1" }}
                />

                <Tooltip
                  formatter={(value) =>
                    `${Number(value).toFixed(2)}%`
                  }
                  contentStyle={{
                    background: "#1e293b",
                    border: "1px solid #475569",
                    color: "#fff"
                  }}
                />

                <Legend verticalAlign="top" />

                <Scatter
                  name="效率前緣"
                  data={toChartData(portfolio.frontier)}
                  line={{
                    stroke: "#60a5fa",
                    strokeWidth: 3
                  }}
                  lineType="joint"
                  shape={() => null}
                  isAnimationActive={false}
                />

                {tangency && (
                  <Scatter
                    name="CAL"
                    data={toChartData(portfolio.cal)}
                    line={{
                      stroke: "#f59e0b",
                      strokeWidth: 2
                    }}
                    lineType="joint"
                    shape={() => null}
                    isAnimationActive={false}
                  />
                )}

                <Scatter
                  name="GMV"
                  data={toChartData([portfolio.gmv])}
                  fill="#ef4444"
                />

                {tangency && (
                  <Scatter
                    name="P"
                    data={toChartData([tangency])}
                    fill="#22c55e"
                  />
                )}

                {pointC && (
                  <Scatter
                    name="C"
                    data={toChartData([pointC])}
                    fill="#a78bfa"
                  />
                )}
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <div style={{ marginTop: 24 }}>
            <h3>個人配置 C</h3>

            {tangency ? (
              <>
                <p>投資於 P：{allocation}%</p>

                <input
                  type="range"
                  min="0"
                  max="140"
                  step="5"
                  value={allocation}
                  onChange={(e) =>
                    setAllocation(Number(e.target.value))
                  }
                  style={{
                    width: "100%",
                    accentColor: "#a78bfa"
                  }}
                />

                <p style={{
                  fontSize: 13,
                  color: "#94a3b8"
                }}>
                  超過 100% 代表理論槓桿配置，
                  未計入實際借款成本。
                </p>
              </>
            ) : (
              <p style={{ color: "#fbbf24" }}>
                目前假設下沒有正超額報酬的切點組合，
                因此不顯示 CAL 與 C。
              </p>
            )}
          </div>

          <div style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
            marginTop: 24
          }}>
            {metrics.map(([title, value]) => (
              <div
                key={title}
                style={{
                  background: "#1e293b",
                  padding: 16,
                  borderRadius: 12
                }}
              >
                <p style={{ color: "#cbd5e1" }}>
                  {title}
                </p>

                <h3 style={{ color: "#93c5fd" }}>
                  {value}
                </h3>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
