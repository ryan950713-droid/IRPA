"use strict";

// Hierarchical Risk Parity (HRP), single linkage + quasi diagonal ordering
// + recursive bisection. Uses real annualized covariance matrix.
function calculateHRP(assets, covariance, riskFreeRate = 0) {
  const n = assets?.length;
  if (!Number.isInteger(n) || n < 2 || n > 30 ||
      !Array.isArray(covariance) || covariance.length !== n ||
      covariance.some(row => !Array.isArray(row) || row.length !== n ||
        row.some(x => !Number.isFinite(x)))) {
    throw new Error('HRP：資產或共變異數矩陣格式不正確');
  }
  const variances = Array.from({ length: n }, (_, i) => covariance[i][i]);
  if (variances.some(v => !(v > 0))) throw new Error('HRP：資產變異數必須大於零');
  const dist = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      const c = covariance[i][j] / Math.sqrt(variances[i] * variances[j]);
      return Math.sqrt(Math.max(0, (1 - Math.max(-1, Math.min(1, c))) / 2));
    })
  );
  let nextId = n;
  let clusters = Array.from({length:n}, (_,i)=>({id:i, leaves:[i], left:null,right:null}));
  const linkage = [];
  function pairDistance(a,b) {
    let v = Infinity;
    for (const i of a.leaves) for (const j of b.leaves) v = Math.min(v, dist[i][j]);
    return v;
  }
  while (clusters.length > 1) {
    let ia = 0, ib = 1, nearest = Infinity;
    for (let i=0;i<clusters.length;i++) for (let j=i+1;j<clusters.length;j++) {
      const d = pairDistance(clusters[i],clusters[j]);
      if (d < nearest - 1e-14 || (Math.abs(d-nearest)<1e-14 &&
          (clusters[i].id < clusters[ia].id || (clusters[i].id === clusters[ia].id && clusters[j].id < clusters[ib].id)))) {
        nearest=d;ia=i;ib=j;
      }
    }
    const a=clusters[ia],b=clusters[ib];
    const merged={id:nextId++,leaves:[...a.leaves,...b.leaves],left:a,right:b};
    linkage.push({left:a.id,right:b.id,distance:nearest,size:merged.leaves.length});
    clusters=clusters.filter((_,k)=>k!==ia&&k!==ib);
    clusters.push(merged);
  }
  function orderedLeaves(node) {
    return node.left ? [...orderedLeaves(node.left),...orderedLeaves(node.right)] : node.leaves;
  }
  const order=orderedLeaves(clusters[0]);
  function clusterVariance(indices) {
    const inv = indices.map(i=>1/variances[i]);
    const total=inv.reduce((a,b)=>a+b,0);
    const w=inv.map(x=>x/total);
    let result=0;
    for(let a=0;a<indices.length;a++) for(let b=0;b<indices.length;b++) {
      result += w[a]*covariance[indices[a]][indices[b]]*w[b];
    }
    return Math.max(result,0);
  }
  const weights=Array(n).fill(1);
  const queue=[order];
  while(queue.length) {
    const indices=queue.shift();
    if(indices.length<=1)continue;
    const midpoint=Math.floor(indices.length/2);
    const left=indices.slice(0,midpoint),right=indices.slice(midpoint);
    const vl=clusterVariance(left),vr=clusterVariance(right);
    const alpha=(vl+vr)>0 ? vr/(vl+vr) : 0.5;
    for(const i of left)weights[i]*=alpha;
    for(const i of right)weights[i]*=1-alpha;
    queue.push(left,right);
  }
  const total=weights.reduce((a,b)=>a+b,0);
  const normalized=weights.map(x=>x/total);
  const expectedReturn=normalized.reduce((s,w,i)=>s+w*assets[i].expectedReturn,0);
  let variance=0;
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) variance+=normalized[i]*covariance[i][j]*normalized[j];
  const risk=Math.sqrt(Math.max(0,variance));
  return {
    weights:normalized,
    expectedReturn,risk,
    sharpe:risk>0 ? (expectedReturn-riskFreeRate)/risk : null,
    order:order.map(i=>assets[i].name),
    linkage,
    method:'HRP-single-linkage-recursive-bisection',
    constraints:'long-only; weights sum to 1',
  };
}
module.exports={calculateHRP};
