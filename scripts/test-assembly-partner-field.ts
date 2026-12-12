import { generateAssemblyField, buildAssemblyField } from "@/engine/assembly/game-engine";
const names=["X","Telangana Front","INDIA Alliance","Left Front","BRS Alliance","NDA"];
const cons=Array.from({length:119},(_,i)=>({id:"c"+i,state:"Telangana",name:"c"+i,allocatedPartyId:i<70?"BRS":i<91?"CPI":i<112?"CPM":"AIMIM",regionId:["r1","r2","r3"][i%3]})) as any;
for(const n of names){
 let bad=0,max=0;
 for(let i=0;i<100;i++){
  const setup:any={state:"Telangana",playerPartyId:"BRS",allianceName:n,partyIds:["BRS","CPI","CPM","AIMIM"],allianceType:"alliance"};
  const field=generateAssemblyField(setup,119);
  const r=buildAssemblyField({setup,constituencies:cons,field});
  const c:Record<string,number>={};
  r.allocationsById.forEach(a=>a.forEach(x=>c[x.partyId]=(c[x.partyId]??0)+1));
  max=Math.max(max,c.AIMIM??0); if((c.AIMIM??0)>7)bad++;
 }
 if(bad) throw new Error(`${n}: a chosen partner contests more seats than the player gave it (max ${max})`);
}

console.log("ok - chosen partners never get a second candidate slate");
