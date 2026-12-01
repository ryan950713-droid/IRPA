import {
    ResponsiveContainer,
  ScatterChart,         
  Scatter,             
  XAxis,              
  YAxis,                
  CartesianGrid,      
  Tooltip             
} from "recharts";
import { calculateFrontier } from "../utils/portfolioMath";
import{useState} from "react";
export default function EfficientFrontier() {

const { frontier, gmv, tangency, cal } = calculateFrontier();
const[weight, setWeight] = useState (50)
const w =weight/100;
const riskFreeRate = 3;
const returnC =riskFreeRate + w * (tangency.returnRate - riskFreeRate);
const riskC = w * tangency.risk;
const portfolioC ={risk: riskC, returnRate: returnC, sharpe: (returnC - riskFreeRate) / riskC, weightA: w * tangency.weightA, weightB: w * tangency.weightB};
return (
    <div>
<p>兩資產投資組合之風險與預期報酬分析</p>
<h3>個人投資組合 </h3>
<p>組合 C 預期年報酬：{returnC.toFixed(2)}%</p>
<p>組合 C 年化波動率：{riskC.toFixed(2)}%</p>

<p> 風險資產 p :{weight}%</p>
<p> 無風險資產 :{100 - weight}%</p>
<input
type = "range"
min = "0"
max = "100"
step ="1"
value = {weight}
onChange = {(e) => setWeight(parseInt(e.target.value))}
></input>

<h3>最大 Sharpe Ratio 投資組合</h3>

<p>預期年報酬：{tangency.returnRate.toFixed(2)}%</p>

<p>年化波動率：{tangency.risk.toFixed(2)}%</p>

<p>Sharpe Ratio：{tangency.sharpe.toFixed(3)}</p>

<p>資產 A 權重：{(tangency.weightA * 100).toFixed(0)}%</p>

<p>資產 B 權重：{(tangency.weightB * 100).toFixed(0)}%</p>

 {/* 設定圖表空間，增加高度避免 X 軸標題被遮住 */}
<div style={{ width: "100%", height: 500, paddingBottom: 40 }}>
  {/* Y 軸標題與圖表使用左右排列 */}
<div style={{
  display: "flex",
  width: "100%",
  height: 500,
  alignItems: "center"
}}>

  {/* Y 軸直排標題 */}
  <div style={{
    writingMode: "vertical-rl",
    textOrientation: "upright",
    marginRight: 8,
    flexShrink: 0
  }}>
    預期年報酬（%）
  </div>

  {/* 原本的圖表容器 */}
  <div style={{ flex: 1, minWidth: 0, height: 500 }}></div>

  {/* 讓圖表配合容器大小 */}
  <ResponsiveContainer>

    {/* 建立風險與報酬的散佈圖 */}
    <ScatterChart>

      {/* 顯示背景格線 */}
      <CartesianGrid strokeDasharray="3 3" />

     
{/* X 軸：顯示年化波動率刻度 */}
<XAxis
  type="number"
  dataKey="risk"
  name="年化波動率"
  unit="%"
/>
   <YAxis
  type="number"
  dataKey="returnRate"
  name="預期年化報酬"
  unit="%"/>


   {/* 建立散佈圖並設定四周留白 */}
<ScatterChart
  margin={{
    top: 20,     
    right: 30,   
    bottom: 20, 
    left: 10     
  }}
>
</ScatterChart>
      {/* 顯示滑鼠提示資訊 */}
      <Tooltip />

      {/* 繪製效率前緣 */}
      <Scatter
        name="效率前緣"
        data={frontier}
        fill="#2563eb"
        line
      />

      {/* 標示最小變異投資組合 */}
      <Scatter
        name="最小變異組合 GMV"
        data={[gmv]}
        fill="#dc2626"/>
        
    <Scatter
  name="最大 Sharpe Ratio 組合 P"
  data={[tangency]}
  fill="#16a34a"
/>
{/* 繪製資本配置線 CAL */}
<Scatter
  name="資本配置線 CAL"
  data={cal}
  fill="#ea580c"
  line
  lineType="joint"
  shape={() => null}
/>
 

<Scatter
  name="個人投資組合 C"
  data={[portfolioC]}
  fill="#ff0000"
/>

  年化波動率（%）

    </ScatterChart>
  </ResponsiveContainer>

</div> {/* 結束圖表容器 */}
</div> {/* 結束 Y 軸標題與圖表的左右排列 */}

{/* X 軸標題：置中顯示在整張圖表下方 */}
<div style={{ width: "100%", textAlign: "center", marginTop: 8 }}>
  年化波動率（%）
</div>

</div> 
  );
}