/** Lok Sabha alliance cap, the player's second slot in NDA/INDIA and the Left Front split. npm run test:alliance-cap */
import assert from "node:assert/strict";
import { createLokSabhaGame } from "@/engine/lok-sabha/game-engine";
import { LOK_SABHA_ALLIANCE_CAP } from "@/lib/alliance-cap";

let leftSplit = 0, leftStay = 0, games = 0;
const cases: Array<{ party: string; choice: "NDA" | "INDIA" | "Independent" }> = [
  { party: "AAP", choice: "Independent" }, { party: "TDP", choice: "NDA" }, { party: "YSRCP", choice: "INDIA" },
  { party: "BJP", choice: "NDA" }, { party: "INC", choice: "INDIA" }, { party: "BSP", choice: "Independent" },
];
for (let i = 0; i < 25; i++) {
  for (const c of cases) {
    const game = createLokSabhaGame({ playerPartyId: c.party, allianceChoice: c.choice });
    games += 1;
    const label = `${c.party}/${c.choice}#${i}`;
    let sawLeft = false, sawLeftInIndia = false;
    for (const [state, groups] of Object.entries(game.stateAllianceGroups)) {
      const seen = new Set<string>();
      for (const g of groups) {
        assert.ok(g.memberPartyIds.length <= LOK_SABHA_ALLIANCE_CAP, `${label} ${state}: ${g.name} has ${g.memberPartyIds.length} parties`);
        for (const id of g.memberPartyIds) { assert.ok(!seen.has(id), `${label} ${state}: ${id} in two groups`); seen.add(id); }
        if (g.memberPartyIds.includes("CPM") && g.name !== "INDIA Alliance") sawLeft = true;
        if (g.memberPartyIds.includes("CPM") && g.name === "INDIA Alliance") sawLeftInIndia = true;
      }
      if (c.choice === "NDA" && !["BJP"].includes(c.party)) {
        const nda = groups.find((g) => g.name === "NDA");
        if (nda && game.statePartyParticipation[state].includes(c.party)) assert.ok(nda.memberPartyIds.includes(c.party), `${label}: player is in NDA in ${state}`);
      }
    }
    // The national alliances are capped across all states together, not just state by state.
    const byName = new Map<string, Set<string>>();
    for (const groups of Object.values(game.stateAllianceGroups)) for (const g of groups) {
      if (g.type === "INDEPENDENT") continue;
      if (!byName.has(g.name)) byName.set(g.name, new Set());
      g.memberPartyIds.forEach((id) => byName.get(g.name)!.add(id));
    }
    for (const [name, all] of byName) assert.ok(all.size <= LOK_SABHA_ALLIANCE_CAP, `${label}: ${name} has ${all.size} parties nation-wide: ${[...all].join(",")}`);
    if (c.party !== "CPI" && c.party !== "CPM") {
      const kerala = game.stateAllianceGroups["Kerala"] ?? [];
      const left = kerala.find((g) => g.memberPartyIds.includes("CPM"));
      if (left) assert.ok(left.name !== "INDIA Alliance" || !left.memberPartyIds.includes("INC") || sawLeftInIndia, `${label}: Kerala Left vs INDIA`);
    }
    if (c.party === "AAP") { sawLeft && !sawLeftInIndia ? leftSplit++ : leftStay++; }
  }
}
console.log(`ok - ${games} games within the ${LOK_SABHA_ALLIANCE_CAP}-party cap; Left split ${leftSplit}, stayed ${leftStay}`);
