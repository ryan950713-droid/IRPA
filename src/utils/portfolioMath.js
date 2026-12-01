export function calculateFrontier() {
  const MuA= 0.08 ;
  const MuB= 0.14 ;
  const sigmaA= 0.12 ;
  const sigmaB= 0.25 ;
 const correlation =0.25;
 const points =[];
for (let i =0 ; i <= 100; i++) {
    const wA = i/100;
    const wB = 1 - wA ;  
    const expectedReturn = wA * MuA + wB * MuB; // 
    const variance = 
    wA ** 2 *sigmaA ** 2 +
    wB ** 2 * sigmaB ** 2 +
    2 * wA *wB *sigmaA * sigmaB * correlation ;
 const risk = Math .sqrt(variance) ;
  points.push({
    risk: risk *100 ,
    returnRate: expectedReturn *100,
   weightA: wA, 
   weightB: wB, 
}) ;}

  const gmv = points.reduce(
    (best, p) => p.risk < best.risk ? p : best
  );
  const frontier = points
    .filter(p => p.returnRate >= gmv.returnRate - 1e-9)
   

    .sort((a, b) => a.risk - b.risk);
    
  const riskFreeRate = 3 ;
  const sharpePoints = frontier.map (p=>({...p ,
    sharpe:(p.returnRate - riskFreeRate)/ p.risk
  }));
  const tangency = sharpePoints.reduce(
    (best, p) => p.sharpe > best.sharpe ? p : best
  );

const cal = [];
const mxRisk = 28;
for (let risk = 0 ; risk <= mxRisk; risk++) {
  const returnRate =riskFreeRate + tangency.sharpe * risk ;
    cal.push({
      risk: risk,
      returnRate: returnRate
    });
  }
  return { frontier, gmv, sharpePoints, tangency, cal };
}









