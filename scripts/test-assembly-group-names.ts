/** State elections: an alliance name needs two or more parties; BJP and INC stay N.D.A and I.N.D.I.A. Run: npx tsx scripts/test-assembly-group-names.ts */
import assert from "node:assert/strict";
import { buildElectionField } from "@/engine/lok-sabha-game-engine";

const STATES = ["Assam", "Tamil Nadu", "Kerala", "West Bengal", "Uttar Pradesh", "Maharashtra"];
let checked = 0;
for (const state of STATES) {
  for (const playerPartyId of ["BJP", "INC"]) {
    const alliance = { id: null, name: "Independent", type: "INDEPENDENT" as const, memberPartyIds: [playerPartyId] };
    const field = buildElectionField(
      { playerPartyId, allianceChoice: "Independent" } as never,
      alliance as never,
      Array.from({ length: 40 }, () => ({ state })),
      "ASSEMBLY",
    ) as { stateAllianceGroups: Record<string, Array<{ name: string; memberPartyIds: string[]; isPlayerAlliance: boolean }>> };
    for (const group of field.stateAllianceGroups[state] ?? []) {
      checked += 1;
      if (group.memberPartyIds.length === 1) {
        const id = group.memberPartyIds[0];
        if (id === "BJP") assert.equal(group.name, "NDA", `${state}: a lone BJP is the NDA`);
        else if (id === "INC") assert.equal(group.name, "INDIA Alliance", `${state}: a lone INC is INDIA`);
        else assert.ok(!group.name.endsWith("+") && group.name !== "NDA" && group.name !== "INDIA Alliance", `${state}: lone ${id} named "${group.name}"`);
      }
      assert.ok(group.memberPartyIds.length > 1 || !group.name.endsWith("+"), `${state}: "${group.name}" is not an alliance`);
    }
  }
}
console.log(`ok - ${checked} state groups named by the one-party rule`);
