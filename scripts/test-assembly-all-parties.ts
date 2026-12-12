/** Every party that can contest an assembly state must stay in the field (no party silently dropped). Run: npx tsx scripts/test-assembly-all-parties.ts */
import assert from "node:assert/strict";
import { generateAssemblyField, planAssemblyAiSeats } from "@/engine/assembly/game-engine";

for (const [state, player, partners] of [["Andhra Pradesh", "TDP", ["JSP"]], ["Andhra Pradesh", "TDP", []], ["Andhra Pradesh", "YSRCP", ["CPI"]]] as const) {
  for (let i = 0; i < 400; i++) {
    const partyIds = [player, ...partners];
    const field = generateAssemblyField({ state, playerPartyId: player, allianceName: "Test+", partyIds, allianceType: partyIds.length > 1 ? "alliance" : "independent" } as never, 175);
    const plans = planAssemblyAiSeats(field, state, [{ id: "r1", name: "r1", seatCount: 175 }]);
    const contesting = new Set<string>([...partyIds, ...plans.flatMap((p) => Object.keys(p.stateShares))]);
    const missing = field.statePartyParticipation[state].filter((id) => !contesting.has(id));
    const seen = new Map<string, number>();
    for (const g of field.stateAllianceGroups[state]) for (const m of g.memberPartyIds) seen.set(m, (seen.get(m) ?? 0) + 1);
    assert.deepEqual([...seen].filter(([, n]) => n > 1), [], `${state} ${partyIds.join("+")} run ${i}: a party sits in two alliance groups`);
    assert.deepEqual(missing, [], `${state} ${partyIds.join("+")} run ${i}: ${missing.join(", ")} would not contest`);
  }
}
console.log("ok - every eligible party contests, 1200 fields");
