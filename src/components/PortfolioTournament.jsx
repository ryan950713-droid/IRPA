import React, { useMemo } from "react";
import {resolveManualWeights} from "../lib/manualWeights.mjs";

const box = { background: "#24242b", border: "1px solid #464651", padding: 16, borderRadius: 12, marginTop: 16, color: "#e5e7eb" };
const th = { padding: "9px 8px", borderBottom: "1px solid #555562", textAlign: "right", whiteSpace: "nowrap" };
const f = x => typeof x === "number" && Number.isFinite(x);
const n = x => f(x) ? x.toFixed(2) : "—";

export function rankPortfolioStrategies(comparison, lossTolerancePct) {
  const source = comparison?.strategies;
  if (!Array.isArray(source) || source.length < 2) return { winner: null, rows: [], status: "missing" };
  const tolerance = lossTolerancePct === "" || lossTolerancePct == null ? null : Number(lossTolerancePct);
  const limit = Number.isFinite(tolerance) && tolerance > 0 && tolerance <= 100 ? tolerance : null;
  const rows = source.map(s => ({...s,
    valid: f(s.sharpe) && f(s.annualReturn) && f(s.annualVolatility) && f(s.mddPct) && s.mddPct >= 0 && s.months > 0,
  })).map(s => ({ ...s, withinRisk: s.valid && (limit === null || s.mddPct <= limit) }));
  const eligible = rows.filter(s => s.withinRisk).sort((a,b) => b.sharpe - a.sharpe || a.mddPct - b.mddPct || a.id.localeCompare(b.id));
  return { winner: eligible[0] || null, rows, status: eligible.length ? (limit === null ? "provisional" : "qualified") : "no_fit", limit };
}

// When no explicit portfolio weights are supplied, use 100 / number of assets.
// This is a presentation/default-allocation rule, NOT a replacement for optimized HRP/GMV/Max-Sharpe weights.
export function defaultEqualWeights(symbols) {
  const entries = Array.isArray(symbols) ? symbols : typeof symbols === "string" ? symbols.split(/[,;\s，、]+/) : [];
  const names = [...new Set(entries.map(x => typeof x === "string" ? x.trim() : x?.symbol || x?.ticker || "").filter(Boolean))];
  if (!names.length) return [];
  return names.map(symbol => ({ symbol, weight: 1 / names.length, percent: 100 / names.length }));
}

export default function PortfolioTournament({ comparison, sharedSettings, suitability, personalResult, personalBacktest }) {
  const manualWeights = useMemo(() => resolveManualWeights(sharedSettings?.symbols, sharedSettings?.weights || {}), [sharedSettings?.symbols, sharedSettings?.weights]);
  const fallbackWeights = manualWeights.valid ? manualWeights.symbols.map(symbol => ({symbol, percent: manualWeights.weights[symbol]})) : [];
  const settingsId = JSON.stringify([sharedSettings?.symbols, sharedSettings?.startDate, sharedSettings?.endDate, sharedSettings?.baseCurrency, Number(sharedSettings?.windowMonths), Number(sharedSettings?.riskFreePct)]);
  const current = comparison?.settingsId === settingsId ? comparison : null;
  const result = useMemo(() => rankPortfolioStrategies(current, suitability?.lossTolerancePct), [current, suitability?.lossTolerancePct]);
  const { winner, rows, status } = result;
  const selectedName = winner?.name || "尚無符合條件的組合";
  return <section style={box} aria-label="IRPA 多策略投資組合比較與推薦">
    <h3 style={{ margin: "0 0 10px" }}>五、投資組合競賽｜樣本外選出最佳候選</h3>
    <p style={{ color: "#b8b8c7", fontSize: 13 }}>將前面研究的不同策略放到相同樣本外期間比較。先排除超過個人可接受回撤的組合，再以 Sharpe 比率最高者勝出；同分時選最大回撤較低者。這是明確的研究評選規則，不是未來報酬保證。</p>
    {!current || !rows.length ? <p style={{ color: "#f8cb72" }}>尚無可比較的共同樣本外結果。請到第四分頁「Rolling 權重」，載入市場資料並執行策略研究，再返回第五分頁。暫時不能宣布勝出組合。</p> : <>
      <div style={{ background: "#183d33", border: "1px solid #397967", borderRadius: 9, padding: 14 }}>
        <div style={{ color: "#b4d9ca", fontSize: 13 }}>{status === "qualified" ? "在已填寫的最大可接受回撤條件下勝出" : status === "provisional" ? "暫定第一名：尚未填寫最大可接受回撤" : "目前沒有符合回撤限制的候選策略"}</div>
        <strong style={{ fontSize: 23, display: "block", marginTop: 5 }}>{selectedName}</strong>
        {winner && <div style={{ marginTop: 8, fontSize: 14 }}>Sharpe：{n(winner.sharpe)}　｜　樣本外年化平均報酬：{n(winner.annualReturn * 100)}%　｜　年化波動：{n(winner.annualVolatility * 100)}%　｜　月頻 MDD：{n(winner.mddPct)}%</div>}
      </div>
      <div style={{ overflowX: "auto", marginTop: 14 }}><table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}><thead><tr>{["策略", "樣本外平均年化報酬", "年化波動", "Sharpe", "月頻 MDD", "是否符合限制"].map((x,i)=><th key={x} style={{...th,textAlign:i===0?"left":"right"}}>{x}</th>)}</tr></thead><tbody>
        {[...rows].sort((a,b)=>(b.withinRisk - a.withinRisk) || (b.sharpe - a.sharpe)).map(r=><tr key={r.id} style={{ background: winner?.id === r.id ? "#253b35" : "transparent" }}><td style={{...th,textAlign:"left"}}>{winner?.id === r.id ? "★ " : ""}{r.name}</td><td style={th}>{n(r.annualReturn * 100)}%</td><td style={th}>{n(r.annualVolatility * 100)}%</td><td style={th}>{n(r.sharpe)}</td><td style={th}>{n(r.mddPct)}%</td><td style={th}>{!r.valid ? "資料不足" : !r.withinRisk ? "超出回撤限制" : "通過"}</td></tr>)}
      </tbody></table></div>
      <p style={{ color: "#b8b8c7", fontSize: 12, marginTop: 12 }}>公平比較基礎：{current.startDate} 至 {current.endDate}；共同樣本外月份約 {current.months} 個；{current.baseCurrency}；{current.windowMonths} 個月估計視窗；每月依既有研究引擎再平衡。{result.limit === null ? "尚未填寫最大可接受虧損，勝出者只代表風險調整後績效最佳。" : `已使用最大可接受回撤 ${result.limit}% 作為篩選條件。`}</p>
    </>}
    {fallbackWeights.length > 0 && <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #464651" }}>
      <strong>全站共用手動配置｜未指定自動等權</strong>
      <p style={{ fontSize: 13, color: "#b8b8c7" }}>目前有 {fallbackWeights.length} 個標的；{manualWeights.source === "equal-default" ? `未填權重，每檔 ${n(100 / fallbackWeights.length)}%` : manualWeights.source === "partial-auto-fill" ? "保留已指定權重，其餘平均補足至 100%" : "使用明確指定的手動權重"}。HRP、GMV、Max Sharpe、CARA 等策略以各自模型結果為準，不會覆寫。這份手動配置不是上方勝出策略的實際持股。</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {fallbackWeights.map(item => <span key={item.symbol} style={{ background: "#303744", border: "1px solid #566075", borderRadius: 6, padding: "5px 9px", fontSize: 13 }}>{item.symbol}：{n(item.percent)}%</span>)}
      </div>
    </div>}
    {!manualWeights.valid && <p style={{color:"#f8cb72"}}>手動權重設定需修正：{manualWeights.error}</p>}
    {personalResult && <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #464651" }}><strong>個人 CARA 效用最適組合：另外展示，不直接併入上述排行榜</strong><p style={{ fontSize: 13, color: "#b8b8c7" }}>目前第三頁 CARA 是樣本內靜態權重；第四頁個人 Rolling 則是另一種動態策略。必須確認相同樣本外月份、再平衡規則、投入方式與交易成本假設後，才能把 CARA 放入同一排名。{personalBacktest?.data?.personal?.records?.length ? `目前個人策略有 ${personalBacktest.data.personal.records.length} 個樣本外月份。` : "尚無個人樣本外紀錄。"}</p></div>}
    <p style={{ fontSize: 12, color: "#b8b8c7" }}>限制：使用月報酬測得的最大回撤，不能視為日頻 MDD；年化平均報酬不是 CAGR。未完整計入交易成本、稅、滑價。資料期間或設定變更後必須重新研究，否則不排名。報告為研究展示而非個別交易指示。</p>
  </section>;
}
