/** State elections: CPI and CPM vary by state (INDIA, Left Front, regional front or alone). Run: npx tsx scripts/test-assembly-left.ts */
import assert from "node:assert/strict";
import { buildElectionField } from "@/engine/lok-sabha-game-engine";

type G = { name: string; memberPartyIds: string[] };
const tally: Record<string, Record<string, number>> = {};
for (const state of ["Andhra Pradesh", "West Bengal", "Kerala", "Tamil Nadu", "Bihar"]) {
  tally[state] = {};
  for (let i = 0; i < 150; i++) {
    const alliance = { id: null, name: "Independent", type: "INDEPENDENT" as const, memberPartyIds: ["BJP"] };
    const field = buildElectionField({ playerPartyId: "BJP", allianceChoice: "Independent" } as never, alliance as never, Array.from({ length: 40 }, () => ({ state })), "ASSEMBLY") as { stateAllianceGroups: Record<string, G[]> };
    const groups = field.stateAllianceGroups[state];
    for (const id of ["CPI", "CPM"]) {
      const g = groups.find((x) => x.memberPartyIds.includes(id));
      if (!g) continue;
      const k = id + ":" + (g.name === "Left Front" ? "Left Front" : g.name === "INDIA Alliance" ? "INDIA" : g.memberPartyIds.length === 1 ? "alone" : "other front");
      tally[state][k] = (tally[state][k] ?? 0) + 1;
    }
  }
}
console.log(JSON.stringify(tally, null, 1));
assert.ok((tally["Andhra Pradesh"]["CPI:Left Front"] ?? 0) > 10, "Left Front appears outside Kerala");
assert.ok((tally["Andhra Pradesh"]["CPI:INDIA"] ?? 0) > 10, "INDIA still common");
assert.ok((tally["Andhra Pradesh"]["CPI:alone"] ?? 0) + (tally["Andhra Pradesh"]["CPI:other front"] ?? 0) > 10, "CPI sometimes leaves INDIA");
assert.equal(tally["Kerala"]["CPI:Left Front"], 150, "Kerala is always Left Front");
console.log("ok");
