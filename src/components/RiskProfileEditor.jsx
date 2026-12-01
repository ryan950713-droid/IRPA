import { useEffect, useMemo, useState } from "react";

const panel = { background: "#242428", border: "1px solid #404040", padding: 16, borderRadius: 12, color: "#e5e7eb", marginTop: 16 };
const inputStyle = { background: "#17171c", color: "#f1f5f9", border: "1px solid #52525b", borderRadius: 8, padding: 9, width: "100%", boxSizing: "border-box" };
const buttonStyle = { border: "1px solid #52525b", borderRadius: 8, background: "#303039", color: "#f1f5f9", padding: "9px 14px", cursor: "pointer" };
const editable = v => v === null || ["string", "number", "boolean"].includes(typeof v);
function parseAnswer(raw, old) {
  if (typeof old === "boolean") { if (raw !== "true" && raw !== "false") throw Error("布林值請使用 true 或 false"); return raw === "true"; }
  if (typeof old === "number") { const n = Number(raw); if (raw.trim() === "" || !Number.isFinite(n)) throw Error("數值答案格式不正確"); return n; }
  if (old === null) { if (raw === "null") return null; return raw; }
  return raw;
}
export default function RiskProfileEditor({ profile, onReassess, onOverrideCE, onUndo, revisionCount=0 }) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(null);
  const [ceDraft, setCeDraft] = useState("");
  const [error, setError] = useState("");
  const answers = profile?.answers;
  const answerKey = useMemo(() => JSON.stringify(answers ?? null), [answers]);
  useEffect(() => { setDraft(answers == null ? null : structuredClone(answers)); setCeDraft(profile?.ce == null ? "" : String(profile.ce)); setError(""); }, [answerKey, profile?.ce]);
  if (!profile) return null;
  const isCollection = Array.isArray(draft) || (draft && typeof draft === "object");
  const entries = isCollection ? Object.entries(draft) : [];
  const setEntry = (key, value) => {
    setDraft(current => { const next = Array.isArray(current) ? [...current] : {...current}; next[key] = value; return next; });
  };
  const saveAnswers = async () => {
    try { setError(""); if (!isCollection) throw Error("原問卷沒有可編輯的答案資料");
      await onReassess({...profile, answers:draft});
    } catch(e) { setError(e.message); }
  };
  const saveCE = () => {
    const value = Number(ceDraft);
    if (ceDraft.trim() === "" || !Number.isFinite(value) || value < 0 || value > 200) { setError("CE 必須介於 0～200 萬元（本情境為 0／200 萬元公平賭局）"); return; }
    setError(""); onOverrideCE(value);
  };
  return <section style={panel}>
    <div style={{display:"flex", justifyContent:"space-between", alignItems:"center",gap:10,flexWrap:"wrap"}}>
      <div><h3 style={{margin:"0 0 6px"}}>風險模型修正與情境調整</h3><div style={{fontSize:13,color:"#a3a3a3"}}>修正答案不需重新作答；CE 情境調整會標為人工覆寫。每次變更都會使舊個人配置與回測失效。</div></div>
      <button type="button" style={buttonStyle} onClick={()=>setExpanded(x=>!x)}>{expanded ? "收合修正工具" : "檢視／修正我的風險資料"}</button>
    </div>
    {expanded && <div style={{display:"grid",gap:16,marginTop:16}}>
      <div style={{borderTop:"1px solid #404040",paddingTop:14}}>
        <strong>方式一：修正確定等值 CE（情境覆寫）</strong>
        <p style={{fontSize:12,color:"#a3a3a3"}}>適用：想比較 CE 改變後的配置，而非聲稱問卷答案也已同步改變。風險溢酬 RP = 100 − CE（萬元）。</p>
        <div style={{display:"flex",gap:8,alignItems:"end",flexWrap:"wrap"}}>
          <label style={{flex:"1 1 180px"}}>CE（萬元）<input aria-label="確定等值 CE" type="number" min="0" max="200" step="1" value={ceDraft} onChange={e=>setCeDraft(e.target.value)} style={inputStyle}/></label>
          <button type="button" style={buttonStyle} onClick={saveCE}>套用 CE 並重算</button>
          <button type="button" style={buttonStyle} onClick={onUndo} disabled={!revisionCount}>還原前一次</button>
        </div>
        <p style={{fontSize:12,color:"#fbbf24"}}>人工 CE 情境調整不等於問卷正式重測；報告會標示為人工調整，第三分頁需重新計算 A 與最適配置。</p>
      </div>
      <div style={{borderTop:"1px solid #404040",paddingTop:14}}>
        <strong>方式二：更正原問卷答案，重新交由原 API 評估</strong>
        {entries.length===0 ? <p style={{color:"#fbbf24"}}>原問卷沒有提供 answers，暫時只能使用 CE 情境修正。</p> : <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:10,marginTop:12}}>
          {entries.map(([key, value])=> <label key={key} style={{fontSize:13,color:"#d4d4d8"}}>題目／欄位 {key}
            {editable(value) ? <input style={inputStyle} aria-label={`答案 ${key}`} value={draft[key] == null ? "null" : String(draft[key])} onChange={e=>{try {setEntry(key,parseAnswer(e.target.value,answers[key]));setError("");}catch(err){setError(err.message);}}}/>
            : <textarea style={{...inputStyle,minHeight:70}} value={JSON.stringify(value,null,2)} readOnly title="複合答案：目前只允許使用原問卷修改，避免誤改內部結構"/>}
          </label>)}
          </div>
          <button style={{...buttonStyle,marginTop:12}} type="button" onClick={saveAnswers}>送回問卷 API 重新評估</button>
          <p style={{fontSize:12,color:"#a3a3a3"}}>欄位名稱來自原問卷資料；複合結構目前唯讀，避免破壞原有答案格式。若重新評估失敗，舊結果不會被新結果覆蓋。</p>
        </>}
      </div>
      {error && <p role="alert" style={{color:"#f87171"}}>{error}</p>}
      <p style={{margin:0,fontSize:12,color:"#a3a3a3"}}>目前 CE：{profile.ce ?? "—"} 萬元；資料類型：{profile.manualCeOverride ? "人工 CE 情境覆寫" : "問卷計算"}；本次可還原的變更數：{revisionCount}</p>
    </div>}
  </section>;
}
