import { useState } from "react";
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

function localDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");


  return `${y}-${m}-${d}`;
}

function MatrixTable({ title, assets, matrix, digits = 4 }) {
  if (!assets?.length || !matrix?.length) return null;

  return (
    <div style={{ marginTop: 28 }}>
      <h3>{title}</h3>

      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            borderCollapse: "collapse",
            width: "100%",
            textAlign: "center"
          }}
        >
          <thead>
            <tr>
              <th style={{ padding: 10 }}>資產</th>

              {assets.map(asset => (
                <th
                  key={asset.name}
                  style={{ padding: 10 }}
                >
                  {asset.name}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {matrix.map((row, i) => (
              <tr key={assets[i]?.name || i}>
                <th style={{ padding: 10 }}>
                  {assets[i]?.name}
                </th>

                {row.map((value, j) => (
                  <td
                    key={j}
                    style={{
                      padding: 10,
                      borderBottom: "1px solid #ddd"
                    }}
                  >
                    {Number.isFinite(value)
                      ? value.toFixed(digits)
                      : "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function defaultDates() {
  const end = new Date();
  end.setDate(end.getDate() - 1);

  const start = new Date(end);
  start.setFullYear(start.getFullYear() - 1);

  return {
    start: localDate(start),
    end: localDate(end)
  };
}

function percent(value) {
  return Number.isFinite(value)
    ? `${(value * 100).toFixed(2)}%`
    : "—";
}

function Metric({ label, portfolio }) {
  if (!portfolio) return null;

  return (
    <div style={{
      border: "1px solid #ddd",
      borderRadius: 12,
      padding: 16,
      flex: 1,
      minWidth: 220
    }}>
      <h3>{label}</h3>
      <p>年化歷史平均報酬率：{percent(portfolio.expectedReturn)}</p>
      <p>年化風險：{percent(portfolio.risk)}</p>
      <p>
        Sharpe Ratio：
        {Number.isFinite(portfolio.sharpe)
          ? portfolio.sharpe.toFixed(4)
          : "—"}
      </p>
    </div>
  );
}

export default function MultiAssetPortfolio({ onResult, sharedSettings, onSharedSettingsChange }) {
  const symbols=sharedSettings.symbols;
  const startDate=sharedSettings.startDate;
  const endDate=sharedSettings.endDate;
  const riskFreeRate=sharedSettings.riskFreePct;
  const baseCurrency=sharedSettings.baseCurrency;
  const update=(key,v)=>onSharedSettingsChange(prev=>({...prev,[key]:v}));
  const setSymbols=v=>update('symbols',v),setStartDate=v=>update('startDate',v),setEndDate=v=>update('endDate',v),setRiskFreeRate=v=>update('riskFreePct',v),setBaseCurrency=v=>update('baseCurrency',v);

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function calculate() {
    setLoading(true);
    setError("");
    setResult(null);
    onResult?.(null);

    try {
      const list = symbols
        .split(/[,，\s\n]+/)
        .map(s => s.trim().toUpperCase())
        .filter(Boolean);

      if (list.length < 2 || list.length > 30) {
        throw new Error("請輸入 2 至 30 檔資產");
      }

      if (new Set(list).size !== list.length) {
        throw new Error("股票代號不可重複");
      }

      const response = await fetch("/api/portfolio/real", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          symbols: list,
          startDate,
          endDate,
          riskFreeRate: Number(riskFreeRate) / 100,
          baseCurrency
        })
      });

      const json = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error || "計算失敗");
      }

      setResult(json);
      onResult?.(json);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
    
  }

  const market = result?.market;
  const data = result?.data;

  const frontier = (data?.frontier || [])
    .filter(p =>
      Number.isFinite(p.risk) &&
      Number.isFinite(p.expectedReturn)
    )
    .map(p => ({
      risk: p.risk * 100,
      expectedReturn: p.expectedReturn * 100
    }))
    .sort((a, b) => a.risk - b.risk);

  const cal = (data?.cal || [])
    .filter(p =>
      Number.isFinite(p.risk) &&
      Number.isFinite(p.expectedReturn)
    )
    .map(p => ({
      risk: p.risk * 100,
      expectedReturn: p.expectedReturn * 100
    }))
    .sort((a, b) => a.risk - b.risk);

  function marker(portfolio) {
    if (!portfolio) return [];
    return [{
      risk: portfolio.risk * 100,
      expectedReturn: portfolio.expectedReturn * 100
    }];
  }

  const inputStyle = {
    padding: 10,
    border: "1px solid #ccc",
    borderRadius: 8,
    width: "100%",
    boxSizing: "border-box"
  };

  return (
    <section style={{ padding: 16 }}>
      <h2>多資產最適投資組合</h2>

      <p>
        資料來源：Yahoo! Finance。
        系統自動取得歷史還原股價，計算投資組合效率前緣。
      </p>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: 14,
        marginBottom: 16
      }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <label>股票／ETF 代號（2～30 檔）</label>
          <textarea
            value={symbols}
            onChange={e => setSymbols(e.target.value)}
            rows={2}
            style={inputStyle}
            placeholder="2317.TW, 2330.TW, 0050.TW"
          />
          <small>
            台股：2317.TW、2330.TW；
            台灣 ETF：0050.TW；
            上櫃股票常使用 .TWO。
            支援跨國股票；系統會依選定基準幣別換算歷史匯率。
          </small>
        </div>

        <div>
          <label>開始日期</label>
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            style={inputStyle}
          />
        </div>

        <div>
          <label>結束日期</label>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            style={inputStyle}
          />
        </div>

        <div>
          <label>無風險利率（%）</label>
          <input
            type="number"
            value={riskFreeRate}
            onChange={e => setRiskFreeRate(e.target.value)}
            step="0.1"
            style={inputStyle}
          />
        </div>

        <div>
          <label>投資組合基準幣別</label>
          <select
            value={baseCurrency}
            onChange={e => setBaseCurrency(e.target.value)}
            style={inputStyle}
          >
            <option value="TWD">TWD — 新台幣</option>
            <option value="USD">USD — 美元</option>
            <option value="JPY">JPY — 日圓</option>
            <option value="EUR">EUR — 歐元</option>
            <option value="GBP">GBP — 英鎊</option>
          </select>
        </div>
      </div>

      <button
        onClick={calculate}
        disabled={loading}
        style={{
          padding: "12px 22px",
          borderRadius: 8,
          cursor: loading ? "wait" : "pointer",
          background: "#2563eb",
          color: "white",
          border: "none"
        }}
      >
        {loading
          ? "正在取得 Yahoo! Finance 行情並最佳化..."
          : "計算真實效率前緣"}
      </button>

      {error && (
        <p style={{ color: "#dc2626", marginTop: 16 }}>
          計算失敗：{error}
        </p>
      )}

      {data && (
        <div style={{ marginTop: 26 }}>
          <h3>歷史資料摘要</h3>

          <p>
            實際資料期間：
            {market?.actualStartDate} ～ {market?.actualEndDate}
            {" ｜ "}共同交易日：{market?.tradingDays}
            {" ｜ "}基準幣別：{market?.baseCurrency || baseCurrency}
          </p>

          <div style={{ overflowX: "auto" }}>
            <table style={{
              borderCollapse: "collapse",
              width: "100%",
              marginBottom: 24
            }}>
              <thead>
                <tr>
                  <th>股票</th>
                  <th>原始幣別</th>
                  <th>匯率來源</th>
                  <th>年化平均報酬率</th>
                  <th>年化波動率</th>
                </tr>
              </thead>
              <tbody>
                {(market?.assets || []).map(asset => (
                  <tr key={asset.name}>
                    <td>{asset.name}</td>
                    <td>{asset.currency || "—"}</td>
                    <td>{asset.fxPair || "無須換匯"}</td>
                    <td>{percent(asset.expectedReturn)}</td>
                    <td>{percent(asset.volatility)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 16,
            marginBottom: 24
          }}>
            <Metric label="GMV｜最小變異數組合"
              portfolio={data.gmv} />

            <Metric label="P｜最大 Sharpe 組合"
              portfolio={data.tangency} />
          </div>

          <h3>效率前緣 Efficient Frontier</h3>

          <div style={{ width: "100%", height: 420 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{
                top: 20, right: 30,
                bottom: 30, left: 10
              }}>
                <CartesianGrid strokeDasharray="3 3" />

                <XAxis
                  type="number"
                  dataKey="risk"
                  name="年化波動率"
                  unit="%"
                  domain={["auto", "auto"]}
                  label={{
                    value: "年化波動率（%）",
                    position: "insideBottom",
                    offset: -15
                  }}
                />

                <YAxis
                  type="number"
                  dataKey="expectedReturn"
                  name="年化報酬率"
                  unit="%"
                  domain={["auto", "auto"]}
                  label={{
                    value: "年化平均報酬率（%）",
                    angle: -90,
                    position: "insideLeft"
                  }}
                />

                <Tooltip
                  formatter={v =>
                    typeof v === "number"
                      ? `${v.toFixed(2)}%`
                      : v
                  }
                />

                <Legend verticalAlign="top" />

                <Scatter
                  name="效率前緣"
                  data={frontier}
                  fill="#2563eb"
                  line={{ stroke: "#2563eb", strokeWidth: 2 }}
                  lineType="joint"
                />

                <Scatter
                  name="CAL 資本配置線"
                  data={cal}
                  fill="#f59e0b"
                  line={{ stroke: "#f59e0b", strokeWidth: 2 }}
                  lineType="joint"
                />

                <Scatter
                  name="GMV"
                  data={marker(data.gmv)}
                  fill="#16a34a"
                />

                <Scatter
                  name="P 最大 Sharpe"
                  data={marker(data.tangency)}
                  fill="#dc2626"
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <h3>最佳投資組合權重</h3>

          <div style={{ overflowX: "auto" }}>
            <table style={{
              borderCollapse: "collapse",
              width: "100%"
            }}>
              <thead>
                <tr>
                  <th>股票代號</th>
                  <th>GMV 權重</th>
                  <th>P 權重</th>
                </tr>
              </thead>

              <tbody>
                {(market?.assets || []).map((asset, i) => (
                  <tr key={asset.name}>
                    <td>{asset.name}</td>
                    <td>{percent(data.gmv?.weights?.[i])}</td>
                    <td>{percent(data.tangency?.weights?.[i])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <MatrixTable
            title="年化共變異數矩陣 Covariance Matrix"
            assets={market?.assets}
            matrix={market?.covariance}
            digits={6}
          />

          <MatrixTable
            title="相關係數矩陣 Correlation Matrix"
            assets={market?.assets}
            matrix={market?.correlation}
            digits={4}
          />

          <p style={{
            fontSize: 13,
            opacity: 0.75,
            marginTop: 20
          }}>
            本模型採用歷史日報酬的年化算術平均值與共變異數，
            預設不允許放空、權重總和為 100%。
            GMV 與 P 為數值最佳化估計結果，
            不代表未來報酬預測或保證。
            CAL 可包含超過 100% 的風險資產曝險，
            但投資組合本身仍採不放空限制。
          </p>
        </div>
      )}
    </section>
  );
}
