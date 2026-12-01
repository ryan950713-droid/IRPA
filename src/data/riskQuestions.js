export const riskQuestions = [
        {
    id: 1,
    type: "choice",
    category: "risk-attitude",
    title: "公平賭局選擇",
    question: "面對以下兩種方案，你會選擇哪一個？",
    options: [
      {
        value: "A",
        label: "確定獲得 100 萬元"
      },
      {
        value: "B",
        label: "50% 獲得 200 萬元，50% 獲得 0 元"
      }
    ]
  },

  {
    id: 2,
    type: "slider",
    category: "risk-attitude",
    title: "確定等值 CE",
    question:
      "面對 50% 獲得 200 萬元、50% 獲得 0 元的賭局，多少確定金額會讓你在兩個方案之間難以抉擇？",
    min: 0,
    max: 200,
    step: 5,
    unit: "萬元",
    expectedValue: 100
  },

  {
    id: 3,
    type: "choice",
    category: "loss-attitude",
    title: "損失風險選擇",
    question: "假設必須承擔一筆損失，你會選擇哪個方案？",
    options: [
      {
        value: "A",
        label: "確定損失 20 萬元"
      },
      {
        value: "B",
        label: "50% 損失 40 萬元，50% 沒有損失"
      }
    ]
  },

  {
    id: 4,
    type: "choice",
    category: "risk-willingness",
    title: "可接受的投資虧損",
    question:
      "假設投資期限為一年，你最多願意承受多少帳面虧損，而不改變原本的投資計畫？",
    options: [
      { value: "A", label: "5% 以內" },
      { value: "B", label: "約 10%" },
      { value: "C", label: "約 20%" },
      { value: "D", label: "30% 或以上" }
    ]
  },


  {
    id: 5,
    type: "choice",
    category: "behavior",
    title: "市場下跌時的反應",
    question:
      "假設投資組合在短期內下跌 20%，且你的財務狀況沒有改變，你最可能怎麼做？",
    options: [
      { value: "A", label: "賣出大部分投資" },
      { value: "B", label: "減少部分持股" },
      { value: "C", label: "維持原有投資配置" },
      { value: "D", label: "重新評估後考慮加碼" }
    ]
  },

  {
    id: 6,
    type: "choice",
    category: "risk-capacity",
    title: "投資期限",
    question:
      "這筆準備投入金融市場的資金，預計多久之後才需要使用？",
    options: [
      { value: "A", label: "1 年以內" },
      { value: "B", label: "1～3 年" },
      { value: "C", label: "3～5 年" },
      { value: "D", label: "5 年以上" }
    ]
  },


  {
    id: 7,
    type: "choice",
    category: "risk-capacity",
    title: "資金流動性需求",
    question:
      "如果突然出現一筆較大的必要支出，你是否需要動用這筆投資資金？",
    options: [
      { value: "A", label: "很可能需要" },
      { value: "B", label: "可能需要動用一部分" },
      { value: "C", label: "不太需要" },
      { value: "D", label: "已有充足預備金，不需動用" }
    ]
  },

  {
    id: 8,
    type: "choice",
    category: "risk-capacity",
    title: "財務承受能力",
    question:
      "考慮收入、必要支出與負債，你目前的財務狀況最接近哪個描述？",
    options: [
      {
        value: "A",
        label: "收支壓力較大，難以承擔投資虧損"
      },
      {
        value: "B",
        label: "收支大致平衡，可承擔少量虧損"
      },
      {
        value: "C",
        label: "收入相對穩定，有一定資金緩衝"
      },
      {
        value: "D",
        label: "財務緩衝充足，可承受較大短期虧損"
      }
    ]
  },

  {
    id: 9,
    type: "choice",
    category: "experience",
    title: "投資經驗",
    question:
      "你對股票、ETF、債券等金融商品的投資經驗，最符合哪個描述？",
    options: [
      { value: "A", label: "幾乎沒有投資經驗" },
      { value: "B", label: "有基本了解，但實際操作不多" },
      { value: "C", label: "有數年投資經驗" },
      { value: "D", label: "經歷過完整市場漲跌週期" }
    ]
  },

  {
    id: 10,
    type: "choice",
    category: "risk-willingness",
    title: "報酬與風險取捨",
    question:
      "假設以下投資組合的報酬及虧損範圍，你比較偏好哪一種？",
    options: [
      {
        value: "A",
        label: "預期年報酬 3%，一年可能虧損約 5%"
      },
      {
        value: "B",
        label: "預期年報酬 6%，一年可能虧損約 15%"
      },
      {
        value: "C",
        label: "預期年報酬 9%，一年可能虧損約 25%"
      },
      {
        value: "D",
        label: "預期年報酬 12%，一年可能虧損約 40%"
      }
    ]
  }

];
