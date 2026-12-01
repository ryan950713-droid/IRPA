"use strict";
const express = require("express");
const crypto = require("node:crypto");
const router = express.Router();

// Free-tier safeguards: one request in flight, bounded retries, and short-lived memory cache.
const CACHE_TTL_MS = 15 * 60 * 1000;
const COOLDOWN_MS = 45 * 1000;
const MAX_CACHE_ENTRIES = 20;
const cache = new Map();
let nextAllowedAt = 0;
let busy = false;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const finite = x => typeof x === "number" && Number.isFinite(x) ? x : null;
const shortText = (x, max = 80) => typeof x === "string" ? x.slice(0, max) : null;
const stats = (x) => x && typeof x === "object" ? Object.fromEntries(
  ["finalWealth", "cagr", "monthlyMDD", "dailyMDD"].map(k => [k, finite(x[k])])
) : null;

function compactSummary(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const risk = input.risk || {};
  const portfolio = input.portfolio || {};
  const backtest = input.backtest || {};
  const suitability = input.suitability || {};
  return {
    risk: { ceWan: finite(risk.ceWan), riskPremiumWan: finite(risk.riskPremiumWan),
      riskAttitude: shortText(risk.riskAttitude), inconsistent: !!risk.inconsistent,
      manualCeOverride: !!risk.manualCeOverride },
    portfolio: input.portfolio ? {
      exposure: finite(portfolio.exposure), cashWeight: finite(portfolio.cashWeight),
      weights: Array.isArray(portfolio.weights) ? portfolio.weights.slice(0, 20).map(w => ({
        ticker: shortText(w?.ticker, 24), weight: finite(w?.weight)
      })) : [],
      estimatedAnnualReturn: finite(portfolio.estimatedAnnualReturn),
      estimatedVolatility: finite(portfolio.estimatedVolatility)
    } : null,
    backtest: input.backtest ? { months: finite(backtest.months),
      firstHold: shortText(backtest.firstHold, 32), lastHold: shortText(backtest.lastHold, 32),
      lump: stats(backtest.lump), dca: stats(backtest.dca) } : null,
    suitability: {
      lossTolerancePct: finite(suitability.lossTolerancePct),
      investmentHorizonYears: finite(suitability.investmentHorizonYears),
      nearTermFundsNeeded: !!suitability.nearTermFundsNeeded
    }
  };
}

const instruction = "你是 IRPA 研究型風險分析文字助手。只能根據提供的 JSON 彙總指標解讀，不要計算新數據，不可臆測未提供的數值，不可保證報酬。以繁體中文簡潔分為：風險偏好、配置解讀、回測及回撤、財務適合度與缺口、重要限制。區分樣本內估計與樣本外結果、風險意願與承受能力、歷史 MDD 與未來風險。人工覆寫 CE 必須標為情境分析。資料缺少時明確說明。不要提供直接買賣指令。";

router.get("/status", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash", busy,
    cooldownSeconds: Math.ceil(Math.max(0, nextAllowedAt - Date.now()) / 1000) });
});

router.post("/interpret", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return res.status(503).json({ success:false, error:"後端尚未設定 GEMINI_API_KEY" });
  const summary = compactSummary(req.body?.summary);
  if (!summary) return res.status(400).json({ success:false, error:"缺少 IRPA 彙總分析資料" });
  const summaryText = JSON.stringify(summary);
  if (summaryText.length > 4500) return res.status(413).json({ success:false, error:"摘要過大，請減少分析標的" });
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  if (!/^[A-Za-z0-9._-]+$/.test(model)) return res.status(400).json({ success:false, error:"GEMINI_MODEL 設定不合法" });
  const digest = crypto.createHash("sha256").update(model + "\n" + summaryText).digest("hex");
  const hit = cache.get(digest);
  if (hit && hit.until > Date.now()) return res.json({success:true,report:hit.report,model,cached:true});
  if (Date.now() < nextAllowedAt) return res.status(503).json({success:false,
    error:`Gemini 服務暫時忙碌，請約 ${Math.ceil((nextAllowedAt-Date.now())/1000)} 秒後再試。`,
    retryAfterSeconds: Math.ceil((nextAllowedAt-Date.now())/1000)});
  if (busy) return res.status(429).json({success:false,error:"已有一份 AI 分析正在處理，請勿重複按送出。"});
  busy = true;
  try {
    const body = JSON.stringify({
      systemInstruction:{parts:[{text:instruction}]},
      contents:[{role:"user",parts:[{text:"以下是 IRPA 彙總數據。請直接解讀，不需重述整份 JSON：\n"+summaryText}]}],
      generationConfig:{temperature:0.2,maxOutputTokens:1000}
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 28000);
      let response, data;
      try {
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":key},
          body, signal:controller.signal
        });
        data = await response.json().catch(() => ({}));
      } catch (e) {
        if (attempt < 2 && (e.name === "AbortError" || e.name === "TypeError")) {
          await delay(1000 * 2**attempt + Math.floor(Math.random()*400));
          continue;
        }
        nextAllowedAt = Date.now() + COOLDOWN_MS;
        return res.status(503).json({success:false,error:"Gemini 暫時無法連線，請稍後再試。"});
      } finally {clearTimeout(timeout);}
      if (response.ok) {
        const report = (data.candidates || []).flatMap(c => c.content?.parts || []).map(p => p.text || "").join("\n").trim();
        if (!report) return res.status(502).json({success:false,error:"Gemini 未產生可顯示內容，可能受到內容限制。"});
        cache.set(digest,{report,until:Date.now()+CACHE_TTL_MS});
        if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
        return res.json({success:true,report,model,cached:false});
      }
      // No automatic replay for 429: could indicate daily free-tier quota exhaustion.
      if (response.status === 429) return res.status(429).json({success:false,
        error:"Gemini 免費額度或速率限制已達上限。請查看 AI Studio 的使用量與限制，勿連續重試。"});
      if (response.status === 503 || response.status === 500 || response.status === 502 || response.status === 504) {
        if (attempt < 2) {
          await delay(1000 * 2**attempt + Math.floor(Math.random()*400));
          continue;
        }
        nextAllowedAt = Date.now() + COOLDOWN_MS;
        return res.status(503).json({success:false,error:"Gemini 模型目前負載較高，已自動重試兩次，請稍後再試。",retryAfterSeconds:45});
      }
      const apiMessage = String(data?.error?.message || "請確認模型、金鑰及使用權限").slice(0,240);
      return res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
        .json({success:false,error:`Gemini API ${response.status}：${apiMessage}`});
    }
  } finally {busy = false;}
});
module.exports = router;
