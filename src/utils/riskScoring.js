
export function calculateRiskAssessment(answers, questions) {
  const ce = answers[2];
  const expectedValue = questions.find(
    (question) => question.id === 2
  )?.expectedValue ?? 100;
  const riskPremium =
    typeof ce === "number"
      ? expectedValue - ce
      : null;
  let riskAttitude = "尚未完成評估";

  if (riskPremium !== null) {
    if (riskPremium > 0) {
      riskAttitude = "此賭局下呈現風險趨避傾向";
    } else if (riskPremium < 0) {
      riskAttitude = "此賭局下呈現風險愛好傾向";
    } else {
      riskAttitude = "此賭局下呈現風險中立的評價";
    }
  }
  const inconsistent =
    (answers[1] === "A" && ce > expectedValue) ||
    (answers[1] === "B" && ce < expectedValue);
  const lossAttitude =
    answers[3] === "A"
      ? "偏好確定損失，避免損失結果的不確定性"
      : answers[3] === "B"
        ? "偏好損失賭局，願意承擔結果的不確定性"
        : "尚未回答";
  function getAnswerLabel(questionId) {

    const question = questions.find(
      (item) => item.id === questionId
    );

    const selectedValue = answers[questionId];

    if (!question || selectedValue === undefined) {
      return "尚未回答";
    }

    if (question.type === "slider") {
      return `${selectedValue} ${question.unit}`;
    }

    const selectedOption = question.options?.find(
      (option) => option.value === selectedValue
    );

    return selectedOption?.label ?? "尚未回答";
  }

  return {
    expectedValue,
    ce,
    riskPremium,
    riskAttitude,
    inconsistent,
    lossAttitude,
    willingness: [
      { title: "可接受的投資虧損", answer: getAnswerLabel(4) },
      { title: "市場下跌時的反應", answer: getAnswerLabel(5) },
      { title: "報酬與風險取捨", answer: getAnswerLabel(10) }
    ],

    capacity: [
      { title: "投資期限", answer: getAnswerLabel(6) },
      { title: "流動性需求", answer: getAnswerLabel(7) },
      { title: "財務承受能力", answer: getAnswerLabel(8) }
    ],

    experience: getAnswerLabel(9)
  };
}
