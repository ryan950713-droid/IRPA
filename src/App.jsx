import EfficientFrontier from "./components/EfficientFrontier" ;
import { useState } from 'react'
import heroImg from './assets/hero.png'
import reactLogo from './assets/react.svg'
import viteLogo from './assets/vite.svg'
import './App.css'
// 引入分析工作區
import AnalysisWorkspace from "./components/AnalysisWorkspace";
function App() {
  const [count, setCount] = useState(0)


return (
  <>
    {/* IRPA 網站主要內容 */}
    <section id="center">

      <div className="hero">
        <img src={heroImg} className="base" width="170" height="179" alt="" />
        <img src={reactLogo} className="framework" alt="React logo" />
        <img src={viteLogo} className="vite" alt="Vite logo" />
      </div>

      {/* IRPA 標題與金融圖表 */}
      <div>
        <h1>IRPA 投資風險偏好分析系統</h1>

        {/* 效率前緣、GMV、P 與 CAL */}
        <AnalysisWorkspace />
      </div>

    </section>
  </>
);

}

export default App
