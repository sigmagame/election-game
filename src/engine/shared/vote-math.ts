/** Seeded random numbers and vote splitting, used by both the Lok Sabha and the Assembly elections. */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i=0;i<text.length;i++) { h ^= text.charCodeAt(i); h = Math.imul(h,16777619); }
  return h >>> 0;
}
export function randomFor(seed: number): () => number {
  let x = seed >>> 0;
  return () => { x += 0x6D2B79F5; let t=x; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
}
export function allocateVotes(total: number, weights: Array<{id:string;weight:number}>): Record<string,number> {
  const sum=weights.reduce((a,x)=>a+Math.max(0,x.weight),0);
  if (!sum || total<=0) return {};
  const raw=weights.map(x=>({id:x.id,exact:total*Math.max(0,x.weight)/sum}));
  const out:Record<string,number>={}; let used=0;
  raw.forEach(x=>{out[x.id]=Math.floor(x.exact);used+=out[x.id];});
  raw.sort((a,b)=>(b.exact-Math.floor(b.exact))-(a.exact-Math.floor(a.exact)));
  for(let i=0;i<total-used;i++) out[raw[i%raw.length].id]+=1;
  return out;
}
