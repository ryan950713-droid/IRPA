import React, { useMemo } from "react";
import { suitabilityAnalysis } from "./PersonalSuitability";

const palette = { panel: "#26262c", border: "#43434d", muted: "#b6b8c7", text: "#edf0f8", gold: "#f8cb72", green: "#76d7ab", blue: "#93bcff" };
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const fmtPct = (value) => finite(value) ? `${(value * 100).toFixed(2)}%` : "—";
const fmtMoney = (value) => finite(value) ? new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(value) : "—";
const clip = (value) => finite(value) ? Math.max(0, Math.min(1, value)) : 0;
const block = { background: palette.panel, border: `1px solid ${palette.border}`, borderRadius: 12, padding: 16, marginTop: 14 };
const td = { borderBottom: `1px solid ${palette.border}`, padding: "9px 8px", textAlign: "right" };

/**
 * Rule-based recommendation: NEVER generate/alter model weights, infer suitability
 * from CE alone, or conflate a fixed in-sample allocation with a rolling strategy.
 */
export function buildPortfolioRecommendation({ riskProfile, personalResult, personalBacktest, suitability, sharedSettings }) {
  const check = [];
  if (!riskProfile) return { state: "unavailable", title: "尚無風險評估", checks: ["請先完成第一分頁風險測驗。"], allocations: [] };
  if (riskProfile.inconsistent) check.push("問卷結果具有不一致旗標，必須先複核風險偏好。");
  if (riskProfile.manualCeOverride) check.push("目前 CE 經人工情境調整，屬情境分析而非原問卷估計結果。");

  const opt = personalResult?.optimal;
  const names = personalResult?.market?.assetNames;
  if (!Array.isArray(names) || !Array.isArray(opt?.weights) || names.length !== opt.weights.length || !names.length ||
      !opt.weights.every(w => finite(w) && w >= -1e-8 && w <= 1 + 1e-8) ||
      !finite(opt.cashWeight) || opt.cashWeight < -1e-8 ||
      Math.abs(opt.weights.reduce((a,b) => a+b,0) + opt.cashWeight - 1) > 0.002) {
    return { state: "unavailable", title: "尚無可檢核的配置", checks: ["請先在第三分頁完成個人效用最適配置，再到第四分頁執行回測。"], allocations: [] };
  }

  const allocations = names.map((name, i) => ({ name, weight: clip(opt.weights[i]) }));
  if (opt.cashWeight > 1e-8) allocations.push({ name: "現金（回測假設 0% 報酬）", weight: clip(opt.cashWeight) });
  const p = personalBacktest?.data?.personal;
  const records = p?.records;
  const lump = p?.strategies?.lump?.stats;
  const dca = p?.strategies?.dca?.stats;
  const dailyMDD = p?.daily?.strategies?.lump?.dailyMDD;
  const hasOOS = Array.isArray(records) && records.length > 0 && finite(lump?.finalWealth) && finite(lump?.monthlyMDD);
  if (!hasOOS) check.push("尚缺個人化 Rolling 樣本外回測，無法驗證歷史策略表現。");
  if (!finite(dailyMDD)) check.push("尚無單筆投入日頻 MDD，無法檢查歷史最大回撤。");
  const suitabilityResult = suitabilityAnalysis({
    lossTolerancePct: suitability?.lossTolerancePct ?? "",
    emergencyCash: suitability?.emergencyCash ?? "",
    monthlyEssentialExpenses: suitability?.monthlyEssentialExpenses ?? "",
    investmentHorizonYears: suitability?.investmentHorizonYears ?? "",
    nearTermFundsNeeded: suitability?.nearTermFundsNeeded === true,
    dailyMDD,
  });
  const blockingIssues = [...suitabilityResult.issues];
  const missing = [...suitabilityResult.missing];
  const showMax = Number(sharedSettings?.maxWeightPct);
  if (Number.isFinite(showMax) && showMax > 0 && allocations.some(x => x.name !== "現金（回測假設 0% 報酬）" && x.weight * 100 > showMax + 0.01)) {
    blockingIssues.push(`目前有單一標的高於共用權重上限 ${showMax}%，請重新計算。`);
  }
  if (riskProfile.inconsistent) blockingIssues.push("風險測驗需複核。");
  const state = blockingIssues.length ? "caution" : (!hasOOS || missing.length || riskProfile.manualCeOverride) ? "pending" : "qualified";
  const title = state === "qualified" ? "符合目前設定條件的研究候選配置" : state === "caution" ? "暫不建議採用此配置" : "候選配置：尚待驗證";
  return { state, title, allocations, opt, lump, dca, dailyMDD, hasOOS, records, suitabilityResult, blockingIssues, missing, checks: check,
    method: "靜態配置：依樣本內歷史估計求得個人效用最適權重；Rolling 回測：每月用過往視窗重估權重，兩者不是同一固定持倉策略。" };
}

export default function PortfolioRecommendation(props) {
  const result = useMemo(() => buildPortfolioRecommendation(props), [props.riskProfile, props.personalResult, props.personalBacktest, props.suitability, props.sharedSettings]);
  const stateColor = result.state === "qualified" ? palette.green : palette.gold;
  const hasAllocations = result.allocations.length > 0;
  const barColors = ["#579df1", "#4abdaa", "#e4ac72", "#ac8bdf", "#7fa1b0", "#c8c8d0"];
  return <section style={{ ...block, color: palette.text }} aria-label="IRPA 系統最終投資組合推薦">
    <h3 style={{ marginTop: 0 }}>五、IRPA 系統最終投資組合推薦（無須 AI）</h3>
    <p style={{ color: palette.muted, fontSize: 13 }}>推薦規則：先依個人 CE／CARA 建立效用最適候選配置，再檢查歷史樣本外回測、日頻 MDD 與自填財務承受能力。模型不擅自更改權重。</p>
    <div style={{ border: `1px solid ${stateColor}`, padding: 12, borderRadius: 9, color: stateColor, fontWeight: 700 }}>{result.title}</div>
    {hasAllocations && <>
      <h4>候選投資組合權重（第三分頁靜態估計）</h4>
      <div style={{ display: "flex", height: 20, width: "100%", borderRadius: 5, overflow: "hidden", background: "#444" }} aria-label="資產配置比例">
        {result.allocations.map((a,i) => <div key={`${a.name}-${i}`} style={{ width: `${a.weight*100}%`, background: barColors[i%barColors.length] }} title={`${a.name}：${fmtPct(a.weight)}`} />)}
      </div>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={{ ...td, textAlign: "left" }}>資產</th><th style={td}>配置權重</th></tr></thead><tbody>
        {result.allocations.map((a,i) => <tr key={`${a.name}-${i}`}><td style={{ ...td, textAlign: "left" }}><span style={{ display: "inline-block", background: barColors[i%barColors.length], width: 9, height: 9, marginRight: 8, borderRadius: 2 }} />{a.name}</td><td style={td}>{fmtPct(a.weight)}</td></tr>)}
      </tbody></table></div>
      <p>樣本內歷史年化平均：<strong>{fmtPct(result.opt.annualReturn)}</strong>；樣本內年化波動率：<strong>{fmtPct(result.opt.volatility)}</strong>。</p>
    </>}
    <h4>樣本外驗證（個人 Rolling 動態策略，非上述固定權重）</h4>
    {result.hasOOS ? <>
      <p style={{ color: palette.muted, fontSize: 13 }}>樣本外期間：{result.records[0]?.holdDate ?? "—"} ～ {result.records[result.records.length - 1]?.holdDate ?? "—"}；{result.records.length} 個持有月。</p>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{["模式", "期末財富", "CAGR", "月頻 MDD", "日頻 MDD"].map(c => <th key={c} style={td}>{c}</th>)}</tr></thead><tbody>
        {[ ["單筆投入", result.lump, result.dailyMDD], ["定期定額", result.dca, props.personalBacktest?.data?.personal?.daily?.strategies?.dca?.dailyMDD] ].map(([mode, stat, dd]) => <tr key={mode}><td style={td}>{mode}</td><td style={td}>{fmtMoney(stat?.finalWealth)}</td><td style={td}>{fmtPct(stat?.cagr)}</td><td style={td}>{fmtPct(stat?.monthlyMDD)}</td><td style={td}>{fmtPct(dd)}</td></tr>)}
      </tbody></table></div>
    </> : <p style={{ color: palette.gold }}>第四分頁的個人化 Rolling 回測尚未完成。</p>}
    <h4>推薦審查與原因</h4>
    {result.blockingIssues?.map((item,i) => <p key={`block-${i}`} style={{ color: palette.gold }}>⚠ {item}</p>)}
    {result.missing?.map((item,i) => <p key={`missing-${i}`} style={{ color: palette.muted }}>待提供：{item}</p>)}
    {result.checks?.map((item,i) => <p key={`check-${i}`} style={{ color: palette.muted }}>提醒：{item}</p>)}
    {result.state === "qualified" && <p style={{ color: palette.green }}>已完成本系統的歷史資料及自填條件警示檢查，未觸發既定警示；僅可稱為研究候選方案，不能等同實際投資適合度核准。</p>}
    <p style={{ color: palette.blue, fontSize: 13 }}>{result.method ?? "本系統依可驗證的研究數據顯示推薦判斷。"}</p>
    <p style={{ color: palette.muted, fontSize: 12 }}>限制：歷史表現不保證未來；CARA 結果依賴 CE 與歷史估計。交易費用、稅、滑價、不同市場時區與匯率時點尚未完整納入。樣本外回測驗證的是逐月再平衡策略，不能直接當作靜態候選配置的樣本外績效。此為學術展示／研究決策輔助，不構成個人化投資勸誘。</p>
  </section>;
}
