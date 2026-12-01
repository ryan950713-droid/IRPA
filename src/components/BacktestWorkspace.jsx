
import { useEffect, useState } from "react";
import PersonalSuitability from "./PersonalSuitability";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";

const fields = {
  padding: 9,
  border: "1px solid #404040",
  background: "#242428",
  color: "#e5e7eb",
  borderRadius: 8,
  width: "100%",
  boxSizing: "border-box",
};

const tableCell = {
  padding: 9,
  borderBottom: "1px solid #393940",
  color: "#d1d5db",
  whiteSpace: "nowrap",
};

const columns = [
  ["gmv", "GMV 最小變異數"],
  ["tangency", "P 最大 Sharpe"],
  ["equal", "等權重 1/N"],
];

const pct = (x) =>
  Number.isFinite(x) ? `${(x * 100).toFixed(2)}%` : "—";

const decimal = (x, digits = 4) =>
  Number.isFinite(x) ? x.toFixed(digits) : "—";

function iso(date) {
  return (
    date.getFullYear() +
    "-" +
    String(date.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(date.getDate()).padStart(2, "0")
  );
}

function defaultStart() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 6);
  return iso(date);
}

function defaultEnd() {
  return iso(new Date());
}

function weightDifference(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  if (a.length !== b.length) return null;

  return Math.max(
    ...a.map((value, index) => Math.abs(value - b[index]))
  );
}

function analyseResults(data) {
  const records = Array.isArray(data?.records) ? data.records : [];
  const curves = Array.isArray(data?.curves) ? data.curves : [];

  let sameWeightMonths = 0;
  let differentWeightMonths = 0;
  let fallbackMonths = 0;
  let maximumDifference = 0;

  const weightDetails = records.map((record) => {
    const gmv = record.weights?.gmv ?? [];
    const tangency = record.weights?.tangency ?? [];
    const difference = weightDifference(gmv, tangency);
    const same =
      difference !== null && difference < 1e-8;

    if (same) {
      sameWeightMonths += 1;
    } else {
      differentWeightMonths += 1;
    }

    if (record.tangentFallback) {
      fallbackMonths += 1;
    }

    if (difference !== null) {
      maximumDifference = Math.max(
        maximumDifference,
        difference
      );
    }

    return {
      ...record,
      maximumDifference: difference,
      sameWeight: same,
    };
  });

  const sameNavPoints = curves.filter((row) => {
    return (
      Number.isFinite(row.gmv) &&
      Number.isFinite(row.tangency) &&
      Math.abs(row.gmv - row.tangency) < 1e-8
    );
  }).length;

  return {
    sameWeightMonths,
    differentWeightMonths,
    fallbackMonths,
    maximumDifference,
    sameNavPoints,
    totalNavPoints: curves.length,
    weightDetails,
  };
}

function StatCard({ label, value }) {
  return (
    <div
      style={{
        padding: 14,
        background: "#262626",
        border: "1px solid #404040",
        borderRadius: 10,
      }}
    >
      <div
        style={{
          color: "#a3a3a3",
          fontSize: 13,
          marginBottom: 5,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: "#f5f5f5",
        }}
      >
        {value}
      </div>
    </div>
  );
}

export default function BacktestWorkspace({ personalResult, onResult, onSuitabilityChange, suitability, sharedMaxWeightPct="50", onSharedMaxWeightPctChange, sharedSettings, onSharedSettingsChange }) {
  const symbols=sharedSettings.symbols;
  const startDate=sharedSettings.startDate, endDate=sharedSettings.endDate;
  const baseCurrency=sharedSettings.baseCurrency;
  const update=(key,v)=>onSharedSettingsChange(prev=>({...prev,[key]:v}));
  const setSymbols=v=>update('symbols',v),setStartDate=v=>update('startDate',v),setEndDate=v=>update('endDate',v),setBaseCurrency=v=>update('baseCurrency',v);
  const windowMonths=sharedSettings.windowMonths ?? "12";
  const setWindowMonths=v=>update("windowMonths",v);
  const riskFreePct=sharedSettings.riskFreePct;
  const setRiskFreePct=v=>update("riskFreePct",v);
  const [budget, setBudget] = useState("1000000");
  const [dcaMonths, setDcaMonths] = useState("12");
  const [includeDailyMDD, setIncludeDailyMDD] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dcaNotice, setDcaNotice] = useState("");
  const [result, setResult] = useState(null);

  const [showWeights, setShowWeights] = useState("tangency");
  const [compareWeights, setCompareWeights] = useState(false);
  const [lastRequest, setLastRequest] = useState(null);

  // Invalidate on every input change; prevent stale results leaking into tab 5.
  useEffect(() => {
    setResult(null);
    setLastRequest(null);
    setDcaNotice("");
    onResult?.(null);
  }, [symbols, startDate, endDate, baseCurrency, windowMonths,
      riskFreePct, budget, dcaMonths, includeDailyMDD, sharedMaxWeightPct, personalResult]);

  async function run() {
    setBusy(true);
    setError("");
    setDcaNotice("");
    setResult(null);
    onResult?.(null);

    try {
      const list = symbols
        .toUpperCase()
        .split(/[,，\s]+/)
        .filter(Boolean);

      const cap = Number(sharedMaxWeightPct) / 100;
      const window = Number(windowMonths);
      const rf = Number(riskFreePct) / 100;
      const capital = Number(budget);
      const installments = Number(dcaMonths);
      if (!Number.isFinite(capital) || capital <= 0) throw new Error("模擬資金必須大於 0");
      if (!Number.isInteger(installments) || installments < 1) throw new Error("DCA 分批月數必須為正整數");

      if (list.length < 2 || list.length > 15) {
        throw new Error("請輸入 2～15 檔資產");
      }

      if (new Set(list).size !== list.length) {
        throw new Error("股票代號不可重複");
      }

      if (!startDate || !endDate || startDate >= endDate) {
        throw new Error("開始日期必須早於結束日期");
      }

      if (!Number.isInteger(window) || window < 3) {
        throw new Error("Rolling 視窗必須是至少 3 個月的整數");
      }

      if (
        !Number.isFinite(cap) ||
        cap <= 0 ||
        cap > 1 ||
        list.length * cap < 1 - 1e-9
      ) {
        throw new Error(
          "單檔權重上限無法讓所有資產配置滿 100%"
        );
      }

      if (!Number.isFinite(rf)) {
        throw new Error("無風險利率格式不正確");
      }

      const payload = {
        symbols: list,
        startDate,
        endDate,
        baseCurrency,
        windowMonths: window,
        maxWeight: cap,
        riskFreeRate: rf,
        budget: capital,
        dcaMonths: installments,
        includeDailyMDD,
        ...(personalResult ? {personal: {
          A: personalResult.calibration.boundaryCase === 'CE_AT_LOWER_OUTCOME' ? null : personalResult.calibration.localRelativeA,
          boundary: personalResult.calibration.boundaryCase === 'CE_AT_LOWER_OUTCOME',
          volatilityLimit: personalResult.constraints.volatilityLimit,
        }} : {}),
      };

      setLastRequest(payload);

      // If the out-of-sample window is shorter than requested DCA instalments,
      // the backend reports its exact available limit. Retry once with that limit.
      // Do not silently mislabel a shorter DCA simulation as 12 instalments.
      const requestRolling = async (body) => {
        const response = await fetch("/api/rolling/real", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(body),
        });
        const text = await response.text();
        if (!text) throw new Error(`後端沒有回應（HTTP ${response.status}），請確認 3001 正常運作`);
        let parsed;
        try { parsed = JSON.parse(text); }
        catch { throw new Error(`後端回應無法解析（HTTP ${response.status}）：${text.slice(0,140)}`); }
        return { response, json: parsed };
      };

      let { response, json } = await requestRolling(payload);
      if ((!response.ok || json?.success !== true) && installments > 1) {
        const message = String(json?.error || "");
        // Actual server message example: "DCA 月數必須介於 1～7".
        const match = message.match(/DCA\s*月數[^\d]*1\s*[～~至-]\s*(\d+)/i);
        const available = match ? Number(match[1]) : NaN;
        if (Number.isInteger(available) && available >= 1 && available < installments) {
          const retriedPayload = { ...payload, dcaMonths: available };
          ({ response, json } = await requestRolling(retriedPayload));
          if (response.ok && json?.success === true) {
            setLastRequest(retriedPayload);
            setDcaNotice(`目前期間僅有 ${available} 個可用的樣本外投入月份，DCA 已由原設定 ${installments} 期調整為 ${available} 期；回測採 ${available} 期，並非原設定 ${installments} 期。若需完整 ${installments} 期請延長回測期間或縮短 Rolling 視窗。`);
          }
        }
      }
      if (!response.ok || json?.success !== true) {
        throw new Error(json?.error || `滾動回測失敗（HTTP ${response.status}）`);
      }

      if (
        !json.data ||
        !Array.isArray(json.data.curves) ||
        !Array.isArray(json.data.records) ||
        !json.data.stats
      ) {
        throw new Error(
          "後端資料格式不完整，缺少 curves、records 或 stats"
        );
      }

      // 有要求個人化回測時，不可靜默退回一般三策略。
      if (payload.personal && !json.data.personal) {
        throw new Error(
          "已送出個人化參數，但後端沒有回傳 data.personal；請確認後端已重新啟動。"
        );
      }
      if (payload.personal && includeDailyMDD && !json.data.personal?.daily) {
        throw new Error(
          "一般日頻 MDD 已計算，但後端沒有回傳 data.personal.daily；請檢查個人化日頻路由。"
        );
      }
      if (payload.personal && !json.data.personal?.strategies?.lump?.stats) {
        throw new Error("個人化回測資料不完整：缺少單筆投入績效。");
      }

      setResult(json);
      onResult?.({
        ...json,
        requestedPersonalCE: personalResult?.calibration?.ce ?? null,
      });
    } catch (err) {
      setError(err?.message || "發生未知錯誤");
    } finally {
      setBusy(false);
    }
  }

  // A prior backtest is not valid after any time/asset/rate/window change.
  const requestMatches = Boolean(lastRequest &&
    lastRequest.symbols.join(",") === symbols.toUpperCase().split(/[,，\s]+/).filter(Boolean).join(",") &&
    lastRequest.startDate === startDate && lastRequest.endDate === endDate &&
    lastRequest.baseCurrency === baseCurrency &&
    lastRequest.windowMonths === Number(windowMonths) &&
    lastRequest.riskFreeRate === Number(riskFreePct) / 100 &&
    lastRequest.maxWeight === Number(sharedMaxWeightPct) / 100 &&
    lastRequest.budget === Number(budget) &&
    // Backend may shorten requested DCA when data is insufficient.
    lastRequest.dcaMonths <= Number(dcaMonths) &&
    lastRequest.includeDailyMDD === includeDailyMDD);
  const data = requestMatches ? result?.data : null;
  const market = result?.market || {};
  const diagnosis = data ? analyseResults(data) : null;

  const symbolsInResult = data?.meta?.symbols || [];
  const assetCurrencies = market.assetCurrencies || [];

  return (
    <section className="irpa-backtest" style={{ padding: 16, background: "#15151b", color: "#d1d5db", minHeight: "100%" }}>
      <style>{`
        .irpa-backtest, .irpa-backtest * { box-sizing: border-box; }
        .irpa-backtest h2, .irpa-backtest h3, .irpa-backtest h4,
        .irpa-backtest strong { color: #e5e7eb; }
        .irpa-backtest p { line-height: 1.65; }
        .irpa-backtest label { color: #cbd5e1; }
        .irpa-backtest input:not([type="checkbox"]),
        .irpa-backtest select,
        .irpa-backtest textarea {
          background: #242428;
          color: #e5e7eb;
          border: 1px solid #404040;
          border-radius: 8px;
          color-scheme: dark;
        }
        .irpa-backtest input:focus-visible,
        .irpa-backtest select:focus-visible,
        .irpa-backtest textarea:focus-visible {
          outline: 2px solid #64748b;
          outline-offset: 1px;
        }
        .irpa-backtest input[type="checkbox"] { accent-color: #60a5fa; }
        .irpa-backtest table { color: #d1d5db; }
        .irpa-backtest thead { background: #202027; }
        .irpa-backtest th { color: #cbd5e1; font-weight: 600; }
        .irpa-backtest tbody tr:nth-child(even) { background: #1c1c23; }
        .irpa-backtest tbody tr:hover { background: #2b2b34; }
        .irpa-backtest ::-webkit-scrollbar { width: 10px; height: 10px; }
        .irpa-backtest ::-webkit-scrollbar-thumb {
          background: #4b4b53; border-radius: 6px;
        }
        .irpa-backtest ::-webkit-scrollbar-track { background: #1c1c23; }
      `}</style>
      <h2>動態資產配置與回測 Rolling Window</h2>
      <p style={{background:"#202027",border:"1px solid #45454c",padding:12,borderRadius:8,color:"#cbd5e1"}}>
        指定行情期間：{startDate} ～ {endDate}；共用 Rolling 訓練視窗：{windowMonths} 個月。
        樣本外績效從完成訓練視窗後才開始，不等於指定行情的完整期間。
      </p>

      {personalResult && <p style={{color:'#86efac'}}>已帶入個人效用模型 CE = {personalResult.calibration.ce} 萬元；本次執行會增加個人化樣本外回測。</p>}
      {!personalResult && <p style={{color:'#fbbf24'}}>個人策略尚未啟用：請先在「最適投資組合」計算個人效用配置。原三策略回測仍可照常執行。</p>}
      <p>
        使用 Yahoo! Finance 歷史調整收盤價，
        並以同期匯率換算成共同基準幣別。
        每月使用當時可得的歷史資料估計下一個月的配置權重。
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit,minmax(185px,1fr))",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <label style={{ gridColumn: "1 / -1" }}>
          股票／ETF（逗號分隔）
          <textarea
            rows={2}
            value={symbols}
            onChange={(e) => setSymbols(e.target.value)}
            style={fields}
          />
        </label>

        <label>
          開始日期
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={fields}
          />
        </label>

        <label>
          結束日期
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={fields}
          />
        </label>

        <label>
          基準幣別
          <select
            value={baseCurrency}
            onChange={(e) => setBaseCurrency(e.target.value)}
            style={fields}
          >
            {["TWD", "USD", "JPY", "EUR", "GBP"].map(
              (currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              )
            )}
          </select>
        </label>

        <label>
          Rolling 視窗（月）
          <input
            type="number"
            min="3"
            max="120"
            value={windowMonths}
            onChange={(e) => setWindowMonths(e.target.value)}
            style={fields}
          />
        </label>

        <label>
          單檔權重上限（%）
          <input
            type="number"
            min="1"
            max="100"
            step="1"
            value={sharedMaxWeightPct}
            onChange={(e) => { onSharedMaxWeightPctChange?.(e.target.value); setResult(null); onResult?.(null); }}
            style={fields}
          />
        </label>

        <label>
          年化無風險利率（%）
          <input
            type="number"
            step="0.1"
            value={riskFreePct}
            onChange={(e) => setRiskFreePct(e.target.value)}
            style={fields}
          />
        </label>
        <label>
          投資預算（基準幣別）
          <input type="number" min="1" step="1000" value={budget}
            onChange={(e) => setBudget(e.target.value)} style={fields} />
        </label>
        <label>
          DCA 分批投入月數
          <input type="number" min="1" step="1" value={dcaMonths}
            onChange={(e) => setDcaMonths(e.target.value)} style={fields} />
        </label>
        <label style={{display:'flex',gap:10,alignItems:'center',gridColumn:'1 / -1',color:'#e5e7eb'}}>
          <input type="checkbox" checked={includeDailyMDD} onChange={e=>setIncludeDailyMDD(e.target.checked)} />
          額外計算真實日收盤 MDD（需多下載一輪 Yahoo 日行情）
        </label>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={run}
        style={{
          padding: "11px 20px",
          border: 0,
          borderRadius: 8,
          color: "white",
          background: busy ? "#94a3b8" : "#2563eb",
          cursor: busy ? "not-allowed" : "pointer",
        }}
      >
        {busy
          ? "下載真實行情並計算中…"
          : "執行滾動回測"}
      </button>

      {dcaNotice && <p role="status" style={{color:"#fbbf24",background:"#29251c",border:"1px solid #785a22",padding:12,borderRadius:8}}>{dcaNotice}</p>}

      {error && (
        <p role="alert" style={{ color: "#f87171" }}>
          計算失敗：{error}
        </p>
      )}

      {personalResult && suitability && <PersonalSuitability value={suitability} onChange={onSuitabilityChange} personalDailyMDD={data?.personal?.daily?.strategies?.lump?.dailyMDD} />}
      {result && !requestMatches && <p role="status" style={{padding:12,border:"1px solid #854d0e",borderRadius:8,color:"#fbbf24"}}>回測設定已變更：舊績效及圖表已隱藏。請重新執行滾動回測。</p>}
      {data && (
        <div style={{ marginTop: 24 }}>
          <h3>一、共同月資料與回測假設</h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(150px,1fr))",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <StatCard
              label="月報酬樣本"
              value={data.meta?.observations ?? "—"}
            />

            <StatCard
              label="樣本外回測月數"
              value={data.meta?.backtestMonths ?? "—"}
            />

            <StatCard
              label="Rolling 視窗"
              value={`${data.meta?.windowMonths ?? "—"} 個月`}
            />

            <StatCard
              label="基準幣別"
              value={market.baseCurrency || baseCurrency}
            />
          </div>

          <div
            style={{
              padding: 14,
              border: "1px solid #404040",
              borderRadius: 10,
              marginBottom: 18,
              background: "#242428",
            }}
          >
            <strong>日期與資料期間檢查</strong>

            <p>
              本次指定日期：
              {lastRequest?.startDate || "—"} ～{" "}
              {lastRequest?.endDate || "—"}
            </p>

            <p>
              後端顯示的共同資料期間：
              {market.firstMonth || "—"} ～{" "}
              {market.lastMonth || "—"}
            </p>

            <p>
              NAV 曲線基準日（尚未持有樣本外部位）：
              {data.curves?.[0]?.date || "—"}
            </p>
            <p>
              樣本外實際持有期間：
              {data.records?.[0]?.holdDate || "—"} ～{" "}
              {data.records?.at(-1)?.holdDate || "—"}
            </p>
            <p>
              樣本外 NAV 結束日：
              {data.curves?.at(-1)?.date || "—"}
            </p>

            <p>
              月報酬期數：
              {data.meta?.observations ?? "—"}；
              樣本外月數：
              {data.meta?.backtestMonths ?? "—"}
            </p>

            {Number.isFinite(market.commonReturnMonths) && (
              <p>
                市場資料模組回報的月報酬期數：
                {market.commonReturnMonths}
              </p>
            )}

            {Number.isFinite(market.commonReturnMonths) &&
              market.commonReturnMonths !==
                data.meta?.observations && (
                <p style={{ color: "#f87171" }}>
                  注意：市場資料模組與回測引擎的樣本數不一致，
                  需要檢查 API 路由。
                </p>
              )}

            {data.curves?.length > 0 &&
              data.meta?.observations === 19 && (
                <p style={{ color: "#fbbf24" }}>
                  提醒：本次回測只有 19 個月報酬。
                  如果你預期使用多年歷史資料，
                  請繼續檢查後端日期裁切及共同樣本。
                </p>
              )}
          </div>

          {assetCurrencies.length > 0 && (
            <>
              <h4>各資產原始幣別與可用資料</h4>

              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      <th style={tableCell}>資產</th>
                      <th style={tableCell}>幣別</th>
                      <th style={tableCell}>匯率來源</th>
                      <th style={tableCell}>首筆可用月份</th>
                    </tr>
                  </thead>

                  <tbody>
                    {assetCurrencies.map((asset) => (
                      <tr key={asset.symbol}>
                        <td style={tableCell}>{asset.symbol}</td>
                        <td style={tableCell}>{asset.currency}</td>
                        <td style={tableCell}>
                          {asset.fxPair || "—"}
                        </td>
                        <td style={tableCell}>
                          {asset.firstAvailableMonth || "未提供"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <p style={{ fontSize: 13, color: "#a3a3ad" }}>
            回測假設：每月末重新配置、不計交易成本；
            最大 Sharpe 採有權重上限的數值近似求解；
            MDD 使用月末淨值而非日頻資料，
            可能低估月中或日內回撤。
          </p>

          <h3>二、策略績效比較</h3>

          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                borderCollapse: "collapse",
                width: "100%",
              }}
            >
              <thead>
                <tr>
                  <th style={tableCell}>策略</th>
                  <th style={tableCell}>年化算術平均</th>
                  <th style={tableCell}>年化波動率</th>
                  <th style={tableCell}>Sharpe</th>
                  <th style={tableCell}>月頻 MDD</th>
                  <th style={tableCell}>期末 NAV</th>
                </tr>
              </thead>

              <tbody>
                {columns.map(([key, label]) => {
                  const stat = data.stats?.[key] || {};

                  return (
                    <tr key={key}>
                      <td style={tableCell}>{label}</td>
                      <td style={tableCell}>
                        {pct(stat.annualArithmeticReturn)}
                      </td>
                      <td style={tableCell}>
                        {pct(stat.annualVolatility)}
                      </td>
                      <td style={tableCell}>
                        {decimal(stat.sharpe, 3)}
                      </td>
                      <td style={tableCell}>
                        {pct(stat.monthlyMDD)}
                      </td>
                      <td style={tableCell}>
                        {decimal(stat.finalNAV)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h3>三、策略累積淨值（起始 = 1）</h3>

          <div style={{ width: "100%", height: 370 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data.curves}
                margin={{
                  top: 12,
                  right: 18,
                  left: 0,
                  bottom: 12,
                }}
              >
                <CartesianGrid stroke="#454550" strokeDasharray="3 3" />

                <XAxis
                  dataKey="date"
                  minTickGap={30}
                  tick={{ fill: "#a3a3ad" }}
                  axisLine={{ stroke: "#666672" }}
                />

                <YAxis domain={["auto", "auto"]} tick={{ fill: "#a3a3ad" }} axisLine={{ stroke: "#666672" }} />

                <Tooltip
                  contentStyle={{ background: "#26262e", border: "1px solid #484852", borderRadius: 8, color: "#e5e7eb" }}
                  labelStyle={{ color: "#e5e7eb" }}
                  formatter={(value, name) => [
                    decimal(Number(value)),
                    name,
                  ]}
                />

                <Legend wrapperStyle={{ color: "#cbd5e1" }} />

                <Line
                  name="等權重"
                  type="monotone"
                  dataKey="equal"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />

                <Line
                  name="P 最大 Sharpe"
                  type="monotone"
                  dataKey="tangency"
                  stroke="#dc2626"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />

                <Line
                  name="GMV 最小變異數"
                  type="monotone"
                  dataKey="gmv"
                  stroke="#16a34a"
                  strokeWidth={3}
                  strokeDasharray="8 5"
                  dot={false}
                  activeDot={{ r: 6 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <p style={{ fontSize: 13, color: "#a3a3ad" }}>
            綠色粗虛線為 GMV；紅色實線為 P 最大 Sharpe；
            藍色實線為等權重。
            如果綠線與紅線重疊，
            請查看下方的權重差異診斷，
            不應為了讓曲線分開而修改真實績效。
          </p>

          <h3>四、GMV 與 P 重疊診斷</h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(160px,1fr))",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <StatCard
              label="權重相同月份"
              value={diagnosis.sameWeightMonths}
            />

            <StatCard
              label="權重不同月份"
              value={diagnosis.differentWeightMonths}
            />

            <StatCard
              label="P 回退使用 GMV 次數"
              value={diagnosis.fallbackMonths}
            />

            <StatCard
              label="最大單檔權重差"
              value={pct(diagnosis.maximumDifference)}
            />

            <StatCard
              label="GMV／P 淨值相同點數"
              value={`${diagnosis.sameNavPoints} / ${diagnosis.totalNavPoints}`}
            />
          </div>

          {diagnosis.sameWeightMonths ===
          data.records.length ? (
            <p style={{ color: "#fbbf24" }}>
              注意：GMV 與 P 在所有回測月份的權重都相同。
              這可能是最佳化解相同、
              最大 Sharpe 求解近似不佳，
              或使用 GMV 回退機制。
              需要進一步檢查 rollingEngine.cjs。
            </p>
          ) : (
            <p style={{ color: "#a3a3ad" }}>
              GMV 與 P 並非每個月都使用相同權重。
              如果圖形接近，可能是兩種策略的實際績效相近。
            </p>
          )}

          {diagnosis.fallbackMonths > 0 && (
            <p style={{ color: "#f87171" }}>
              有 {diagnosis.fallbackMonths} 個月
              的最大 Sharpe 未取得有效切點權重，
              系統依目前引擎設計改用 GMV。
              這些月份不應視為獨立求得的最大 Sharpe 組合。
            </p>
          )}

          <h3>五、各月估計權重</h3>

          <label>
            查看策略：{" "}
            <select
              value={showWeights}
              onChange={(e) =>
                setShowWeights(e.target.value)
              }
              style={{
                ...fields,
                width: "auto",
                marginBottom: 12,
              }}
            >
              {columns.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <div
            style={{
              overflowX: "auto",
              maxHeight: 370,
              overflowY: "auto",
            }}
          >
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
              }}
            >
              <thead>
                <tr>
                  <th style={tableCell}>估計日</th>
                  <th style={tableCell}>持有月份</th>

                  {symbolsInResult.map((symbol) => (
                    <th key={symbol} style={tableCell}>
                      {symbol}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {data.records.map((record) => {
                  const weights =
                    record.weights?.[showWeights] || [];

                  return (
                    <tr key={record.estimateDate}>
                      <td style={tableCell}>
                        {record.estimateDate}
                      </td>

                      <td style={tableCell}>
                        {record.holdDate}
                      </td>

                      {symbolsInResult.map((symbol, index) => (
                        <td
                          key={symbol}
                          style={{
                            ...tableCell,
                            textAlign: "right",
                          }}
                        >
                          {pct(weights[index])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 20 }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={compareWeights}
                onChange={(e) =>
                  setCompareWeights(e.target.checked)
                }
              />

              顯示 GMV 與 P 逐月權重比較
            </label>
          </div>

          {compareWeights && (
            <>
              <h3>六、GMV 與 P 逐月比較</h3>

              <div
                style={{
                  overflowX: "auto",
                  maxHeight: 460,
                  overflowY: "auto",
                }}
              >
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      <th style={tableCell}>持有月份</th>
                      <th style={tableCell}>策略</th>

                      {symbolsInResult.map((symbol) => (
                        <th key={symbol} style={tableCell}>
                          {symbol}
                        </th>
                      ))}

                      <th style={tableCell}>
                        最大權重差
                      </th>

                      <th style={tableCell}>
                        回退 GMV
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {diagnosis.weightDetails.flatMap(
                      (record) =>
                        ["gmv", "tangency"].map((method) => {
                          const weights =
                            record.weights?.[method] || [];

                          return (
                            <tr
                              key={`${record.holdDate}-${method}`}
                            >
                              <td style={tableCell}>
                                {record.holdDate}
                              </td>

                              <td style={tableCell}>
                                {method === "gmv"
                                  ? "GMV"
                                  : "P"}
                              </td>

                              {symbolsInResult.map(
                                (symbol, index) => (
                                  <td
                                    key={symbol}
                                    style={{
                                      ...tableCell,
                                      textAlign: "right",
                                    }}
                                  >
                                    {pct(weights[index])}
                                  </td>
                                )
                              )}

                              <td
                                style={{
                                  ...tableCell,
                                  textAlign: "right",
                                }}
                              >
                                {pct(
                                  record.maximumDifference
                                )}
                              </td>

                              <td style={tableCell}>
                                {method === "tangency"
                                  ? record.tangentFallback
                                    ? "是"
                                    : "否"
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {data.cashflow && (
            <div style={{ marginTop: 28 }}>
              <h3>七、DCA 定期投入與 Lump Sum 單筆投入</h3>
              <p style={{ color: "#a3a3a3", fontSize: 13 }}>
                共同初始預算：{Number(data.cashflow.meta.budget).toLocaleString()} {market.baseCurrency || baseCurrency}；
                DCA 分 {data.cashflow.meta.dcaMonths} 個月投入。
                尚未投入現金也計入總資產，現金利息假設為 0%；不計交易成本。
                月頻最大回撤仍保留；勾選日頻計算後會在下方另列日頻 MDD。
              </p>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      {['策略', '投入方式', '期末總資產', '獲利', '總資產 CAGR', '投入資金 XIRR', '月頻 MDD', 'Sortino', 'Calmar', '最長套牢月數'].map(x => <th key={x} style={tableCell}>{x}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {columns.flatMap(([method, label]) => ['lump', 'dca'].map(mode => {
                      const stat = data.cashflow.strategies?.[method]?.[mode]?.stats || {};
                      return (
                        <tr key={`${method}-${mode}`}>
                          <td style={tableCell}>{label}</td>
                          <td style={tableCell}>{mode === 'lump' ? '單筆' : 'DCA'}</td>
                          <td style={tableCell}>{Number.isFinite(stat.finalWealth) ? stat.finalWealth.toLocaleString(undefined, {maximumFractionDigits:0}) : '—'}</td>
                          <td style={tableCell}>{Number.isFinite(stat.profit) ? stat.profit.toLocaleString(undefined, {maximumFractionDigits:0}) : '—'}</td>
                          <td style={tableCell}>{pct(stat.cagr)}</td>
                          <td style={tableCell}>{pct(stat.investedAccountXIRR)}</td>
                          <td style={tableCell}>{pct(stat.monthlyMDD)}</td>
                          <td style={tableCell}>{decimal(stat.sortino,3)}</td>
                          <td style={tableCell}>{decimal(stat.calmar,3)}</td>
                          <td style={tableCell}>{stat.longestUnderwaterMonths ?? '—'}</td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>
              <h4>投入策略總資產曲線（含 DCA 未投入現金）</h4>
              <div style={{ width: "100%", height: 345 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.cashflow.strategies.gmv.lump.curves.map((row, index) => ({
                    date: row.date,
                    gmvL: row.total,
                    gmvD: data.cashflow.strategies.gmv.dca.curves[index]?.total,
                    pL: data.cashflow.strategies.tangency.lump.curves[index]?.total,
                    pD: data.cashflow.strategies.tangency.dca.curves[index]?.total,
                    eqL: data.cashflow.strategies.equal.lump.curves[index]?.total,
                    eqD: data.cashflow.strategies.equal.dca.curves[index]?.total,
                  }))} margin={{ top: 12, right: 15, left: 12, bottom: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#45454d" />
                    <XAxis dataKey="date" minTickGap={30} tick={{fill:'#a3a3a3'}} />
                    <YAxis tick={{fill:'#a3a3a3'}} tickFormatter={v => (v/10000).toFixed(0)+'萬'} />
                    <Tooltip formatter={v => Number(v).toLocaleString(undefined,{maximumFractionDigits:0})} contentStyle={{background:'#242428',color:'#e5e7eb',border:'1px solid #404040'}} />
                    <Legend />
                    <Line type="monotone" dataKey="gmvL" name="GMV 單筆" stroke="#16a34a" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="gmvD" name="GMV DCA" stroke="#16a34a" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                    <Line type="monotone" dataKey="pL" name="P 單筆" stroke="#dc2626" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="pD" name="P DCA" stroke="#dc2626" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                    <Line type="monotone" dataKey="eqL" name="等權重 單筆" stroke="#2563eb" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="eqD" name="等權重 DCA" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p style={{ color: '#a3a3a3', fontSize: 12 }}>
                實線＝單筆，虛線＝定期投入。XIRR 依已投入帳戶現金流計算，
                CAGR 依相同初始預算的總財富計算，兩者定義不同，不能直接互相取代。
              </p>
            </div>
          )}
          {data.personal && (
            <section style={{marginTop:24,padding:16,background:'#262626',border:'1px solid #404040',borderRadius:10,color:'#e5e7eb'}}>
              <h3>九、個人效用最適配置｜Rolling 樣本外回測</h3>
              <p style={{color:'#a3a3a3',fontSize:13}}>每個月只用當時已知的 {data.meta.windowMonths} 個月報酬重新估計權重；風險係數 A 保持本次問卷設定。未使用整段未來資料先挑權重。以下個人策略含風險資產與零報酬現金部位。</p>
              <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['投入方式','期末總資產','CAGR','XIRR','月頻 MDD','日頻 MDD','日/月末資產差額','適合度'].map(k=><th key={k} style={tableCell}>{k}</th>)}</tr></thead><tbody>
                {['lump','dca'].map(mode=>{
                  const s=data.personal.strategies[mode].stats;
                  const daily=data.personal.daily?.strategies?.[mode];
                  const diff=daily?daily.finalWealth-s.finalWealth:null;
                  const tol=Number(suitability?.lossTolerancePct);
                  const isLimit=Boolean(suitability?.lossTolerancePct!==''&&suitability?.lossTolerancePct!=null&&Number.isFinite(tol)&&tol>=0);
                  const breached=isLimit&&daily?Math.abs(daily.dailyMDD)*100>tol:null;
                  return <tr key={mode}>
                    <td style={tableCell}>{mode==='lump'?'單筆投入':'DCA 定期投入'}</td>
                    <td style={tableCell}>{s.finalWealth.toLocaleString(undefined,{maximumFractionDigits:0})}</td>
                    <td style={tableCell}>{pct(s.cagr)}</td><td style={tableCell}>{pct(s.investedAccountXIRR)}</td><td style={tableCell}>{pct(s.monthlyMDD)}</td>
                    <td style={tableCell}>{daily?pct(daily.dailyMDD):'需勾選日頻 MDD'}</td>
                    <td style={{...tableCell,color:diff!==null&&Math.abs(diff)>Math.max(1,s.finalWealth*0.0001)?'#fbbf24':'#e5e7eb'}}>{diff===null?'—':diff.toFixed(2)}</td>
                    <td style={tableCell}>{breached===null?'尚待檢查':breached?'超過容忍度':'未超過容忍度'}</td>
                  </tr>;
                })}
              </tbody></table></div>
              <div style={{width:'100%',height:310,marginTop:20}}><ResponsiveContainer width="100%" height="100%"><LineChart data={data.personal.strategies.lump.curves.map((p,i)=>({date:p.date,lump:p.total,dca:data.personal.strategies.dca.curves[i]?.total}))}>
                <CartesianGrid stroke="#45454d" strokeDasharray="3 3"/><XAxis dataKey="date" minTickGap={30} tick={{fill:'#a3a3a3'}}/><YAxis tick={{fill:'#a3a3a3'}} tickFormatter={v=>(v/10000).toFixed(0)+'萬'}/>
                <Tooltip contentStyle={{background:'#242428',color:'#e5e7eb',border:'1px solid #404040'}} formatter={v=>Number(v).toLocaleString(undefined,{maximumFractionDigits:0})}/><Legend/>
                <Line name="個人組合｜單筆" dataKey="lump" type="monotone" stroke="#22c55e" dot={false} strokeWidth={2}/>
                <Line name="個人組合｜DCA" dataKey="dca" type="monotone" stroke="#60a5fa" dot={false} strokeWidth={2} strokeDasharray="5 5"/>
              </LineChart></ResponsiveContainer></div>
              <p style={{fontSize:12,color:'#a3a3a3'}}>當前模型為候選點數值近似；無借貸、無放空。現金實現報酬假設 0%，估計時仍以輸入無風險利率作效用門檻，兩者須在未來研究中統一。歷史年化均值不是未來報酬承諾。</p>
            </section>
          )}
          {data.daily && (
            <div style={{marginTop:28,padding:16,background:'#242428',border:'1px solid #404040',borderRadius:10,color:'#e5e7eb'}}>
              <h3>八、日頻最大回撤（真實日收盤）</h3>
              <p style={{fontSize:13,color:'#a3a3a3'}}>
                {data.daily.meta.firstDate} ～ {data.daily.meta.lastDate}；{data.daily.meta.priceDays} 個共同估值日。
                每月收盤後重新配置，月內以股數持有，非將月報酬平均分配。
                跨市場休市與不同收盤時間以最近可得歷史報價對齊；不含日內波動。
              </p>
              <div style={{overflowX:'auto'}}>
                <table style={{width:'100%',borderCollapse:'collapse'}}>
                  <thead><tr>{['策略','投入方式','日頻 MDD','峰值日期','谷底日期','日頻期末資產','與月頻期末差額'].map(c=><th key={c} style={tableCell}>{c}</th>)}</tr></thead>
                  <tbody>
                    {columns.flatMap(([method,label])=>['lump','dca'].map(mode=>{
                      const daily=data.daily.strategies?.[method]?.[mode]||{};
                      const monthly=data.cashflow?.strategies?.[method]?.[mode]?.stats?.finalWealth;
                      const diff=Number.isFinite(monthly)&&Number.isFinite(daily.finalWealth)?daily.finalWealth-monthly:null;
                      const mismatch=diff!==null && Math.abs(diff)>Math.max(1,Math.abs(monthly)*0.0001);
                      return <tr key={method+mode}>
                        <td style={tableCell}>{label}</td>
                        <td style={tableCell}>{mode==='lump'?'單筆':'DCA'}</td>
                        <td style={tableCell}>{pct(daily.dailyMDD)}</td>
                        <td style={tableCell}>{daily.peakDate||'—'}</td>
                        <td style={tableCell}>{daily.troughDate||'—'}</td>
                        <td style={tableCell}>{Number.isFinite(daily.finalWealth)?daily.finalWealth.toLocaleString(undefined,{maximumFractionDigits:0}):'—'}</td>
                        <td style={{...tableCell,color:mismatch?'#fbbf24':'#86efac'}}>{diff===null?'—':diff.toLocaleString(undefined,{maximumFractionDigits:2})}{mismatch?' ⚠':''}</td>
                      </tr>;
                    }))}
                  </tbody>
                </table>
              </div>
              <p style={{fontSize:12,color:'#a3a3a3'}}>
                若日頻與月頻期末資產差額顯著，表示歷史報價、換匯或再平衡估值尚需核對；不應直接採信日頻績效。
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
