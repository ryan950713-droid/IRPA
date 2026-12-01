import { useState } from "react";
import { riskQuestions } from "../data/riskQuestions";
import{ calculateRiskAssessment } from "../utils/riskScoring";
import "./RiskAssessment.css";

export default function RiskAssessment({ onComplete }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [finished, setFinished] = useState(false);
  const question = riskQuestions[currentIndex];
  const answer = answers[question.id];

  function saveAnswer(value) {
    setAnswers((previous) => ({
      ...previous,
      [question.id]: value
    }));
  }


function nextQuestion() {

  if (answer === undefined || answer === null) {
    return;
  }
  if (currentIndex < riskQuestions.length - 1) {
    setCurrentIndex(currentIndex + 1);
    return;
  }


  onComplete?.({
    answers: { ...answers },
    ...result
  });

  setFinished(true);
}


  function previousQuestion() {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  }


  function restartAssessment() {
    setAnswers({});
    setCurrentIndex(0);
    setFinished(false);

     onComplete?.(null);
  }


  const expectedValue = riskQuestions[1].expectedValue;
  const ce = answers[2];

  
 
const riskPremium =
  typeof ce === "number"
    ? expectedValue - ce
    : null;
   const result = calculateRiskAssessment(
   answers,
   riskQuestions
);


  return (
    <div className="risk-assessment">

     
      {!finished && (
        <div>

         
          <div className="risk-progress">
            <span>IRPA 投資風險偏好評估</span>
            <span>
              第 {currentIndex + 1}／{riskQuestions.length} 題
            </span>
          </div>

         
          <div className="risk-progress-track">
            <div
              className="risk-progress-fill"
              style={{
                width: `${
                  ((currentIndex + 1) / riskQuestions.length) * 100
                }%`
              }}
            />
          </div>

          
          <h2>{question.title}</h2>

          
          <p className="question-text">
            {question.question}
          </p>

          
          {question.type === "choice" && (
            <div className="risk-options">

              {question.options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`risk-option ${
                    answer === option.value ? "selected" : ""
                  }`}
                  onClick={() => saveAnswer(option.value)}
                >
                  <span className="option-circle">
                    {answer === option.value ? "◉" : "○"}
                  </span>

                  <span>{option.label}</span>
                </button>
              ))}

            </div>
          )}

         
          {question.type === "slider" && (
            <div className="ce-section">

              <h3>你認為等值的確定金額</h3>

              <h2>
                {typeof answer === "number"
                  ? answer
                  : "尚未設定"}{" "}
                {question.unit}
              </h2>

              <input
                type="range"
                min={question.min}
                max={question.max}
                step={question.step}
                value={
                  typeof answer === "number"
                    ? answer
                    : (question.min + question.max) / 2
                }
                onChange={(e) =>
                  saveAnswer(Number(e.target.value))
                }
              />

              <p>
                範圍：{question.min}～{question.max}
                {question.unit}
              </p>

              <p>
                請拖動滑桿，選擇你認為與賭局
                價值相當的確定金額。
              </p>

            </div>
          )}

          
          <div className="risk-navigation">

            <button
              type="button"
              className="risk-back-button"
              disabled={currentIndex === 0}
              onClick={previousQuestion}
            >
              上一題
            </button>

            <button
              type="button"
              className="confirm-button"
              disabled={
                answer === undefined || answer === null
              }
              onClick={nextQuestion}
            >
              {currentIndex === riskQuestions.length - 1
                ? "完成測驗"
                : "下一題"}
            </button>

          </div>

        </div>
      )}

   
      {finished && (
        <div className="risk-result">

          <h2>風險偏好評估完成</h2>

          <p>你已完成全部十題。</p>

          <div className="risk-result-card">
            <p>公平賭局期望值 EV</p>
            <h3>{expectedValue} 萬元</h3>
          </div>

          <div className="risk-result-card">
            <p>確定等值 CE</p>
            <h3>{ce} 萬元</h3>
          </div>

          <div className="risk-result-card">
            <p>風險溢酬 RP</p>
            <h3>{riskPremium} 萬元</h3>
          </div>

          <p className="risk-interpretation">
            {riskPremium > 0
              ? "在此賭局情境中，你呈現風險趨避傾向。"
              : riskPremium < 0
                ? "在此賭局情境中，你呈現風險愛好傾向。"
                : "在此賭局情境中，你的確定等值等於期望值。"}
          </p>
        {result.inconsistent && (
          <p className="risk-interpretation">
        注意：你在第一題的選擇與 CE 金額出現差異，
        建議重新確認這兩題的回答。
        </p>
)}

<div className="risk-result-card">
  <h3>損失風險態度</h3>
  <p>{result.lossAttitude}</p>
</div>
<div className="risk-result-card">
  <h3>投資意願與行為</h3>

  {result.willingness.map((item) => (
    <p key={item.title}>
      <strong>{item.title}：</strong>
      {item.answer}
    </p>
  ))}
</div>
<div className="risk-result-card">
  <h3>財務承受能力</h3>

  {result.capacity.map((item) => (
    <p key={item.title}>
      <strong>{item.title}：</strong>
      {item.answer}
    </p>
  ))}
</div>

<div className="risk-result-card">
  <h3>投資經驗</h3>
  <p>{result.experience}</p>
</div>

<p>
  本結果為初步風險特徵分析，
  尚不代表正式投資適合度評估，
  亦不直接決定股票與債券的配置比例。
</p>
          <button
            type="button"
            className="confirm-button"
            onClick={restartAssessment}
          >
            重新測驗
          </button>

        </div>
      )}

    </div>
  );
}
