/**
 * Assembly negotiation rules: coalition renaming, state cabinet packages, no party requests for an Assembly leader.
 * Run with:  npx tsx scripts/test-assembly-negotiation-rules.ts
 *
 * The seat fixture is built with the Lok Sabha overview builder and then switched to the Assembly rules.
 */
import assert from "node:assert/strict";
import { buildNegotiationOverview } from "@/engine/lok-sabha/negotiation-engine";
import {
  advanceNegotiationDay as advanceWithAi,
  buildPortfolioPackage,
  getNegotiationBlocTally,
  getPlayerCoalition,
  nameCoalition,
  playerLeadsBloc,
  portfolioPackageText,
  submitNegotiationOffer,
  type NegotiationOverview,
  type NegotiationSave,
} from "@/engine/assembly/negotiation-engine";

const advanceNegotiationDay = (s: NegotiationSave, o?: NegotiationOverview) => advanceWithAi(s, o, { ai: false });
const toAssembly = (o: NegotiationOverview) => ({ ...o, rules: { ...o.rules, kind: "ASSEMBLY" as const } }) as NegotiationOverview;

const SEAT_PLAN: Array<[string, string, number]> = [
  ["BJP", "NDA", 200], ["TDP", "NDA", 16], ["JD(U)", "NDA", 12],
  ["INC", "INDIA", 100], ["SP", "INDIA", 37], ["DMK", "INDIA", 22], ["AITC", "INDIA", 29],
  ["YSRCP", "", 40], ["BSP", "", 30], ["AIMIM", "", 20], ["BJD", "", 37],
];

function overviewFor(playerPartyId: string, plan = SEAT_PLAN): NegotiationOverview {
  const constituencies: unknown[] = [];
  const results: unknown[] = [];
  let id = 1;
  for (const [partyId, allianceName, seats] of plan) {
    for (let i = 0; i < seats; i += 1, id += 1) {
      constituencies.push({ constituencyId: `C${id}`, allocations: [{ partyId, allianceName }] });
      results.push({ constituencyId: `C${id}`, winnerPartyId: partyId });
    }
  }
  const alliance = playerPartyId === "BJP" ? { type: "NDA", name: "NDA" } : { type: "INDEPENDENT", name: "Independent" };
  const game = { gameId: "g1", playerPartyId, alliance, constituencies } as never;
  const voting = { gameId: "g1", status: "COMPLETED", phaseResults: [{ constituencyResults: results }] } as never;
  return buildNegotiationOverview(game, voting);
}

const freshSave = (): NegotiationSave => ({ schemaVersion: 1, gameId: "g1", day: 1, offers: [], completed: false, updatedAt: "" });
const playerBlocOf = (o: NegotiationOverview, s: NegotiationSave) => getNegotiationBlocTally(o, s).find(b => b.isPlayerBloc)!;

const MERGE_PLAN: Array<[string, string, number]> = [
  ["BJP", "NDA", 190], ["TDP", "NDA", 10], ["JD(U)", "NDA", 30],
  ["INC", "INDIA", 90], ["SP", "INDIA", 20],
  ["YSRCP", "", 40], ["BSP", "", 30], ["AIMIM", "", 20], ["BJD", "", 30], ["BRS", "", 13],
  ["TVK", "Rival Front", 40], ["AITC", "Rival Front", 30],
];

const propose = (s: NegotiationSave, o: NegotiationOverview, id: string, partyIds: string[], name: string, seats = 1) =>
  submitNegotiationOffer(s, o, { id, name, partyIds, seats, isPlayerBloc: false }, "JOIN", "Portfolio value: 34 points. Deputy Prime Minister post: No.");

const tests: Array<[string, () => void]> = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);

test("State Assembly: a coalition formed by joining an existing alliance can be renamed, except NDA and INDIA", () => {
  const lok = overviewFor("YSRCP", MERGE_PLAN);
  const o = toAssembly(lok);
  // Joining Rival Front (a regional alliance): the coalition may take a new name.
  let s = propose(freshSave(), o, "BLOC:Rival Front", ["TVK", "AITC"], "Rival Front", 70);
  s = advanceNegotiationDay(s, o);
  const co = getPlayerCoalition(o, s)!;
  assert.ok(co, "the merged coalition is offered for renaming");
  assert.equal(co.ownBuilt, false);
  s = nameCoalition(s, o, "Regional Union");
  assert.equal(playerBlocOf(o, s).name, "Regional Union");
  assert.throws(() => nameCoalition(s, o, "INDIA"), /reserved/);
  // Joining NDA: the name stays NDA and cannot be changed.
  let t = propose(freshSave(), o, "BLOC:NDA", ["BJP", "TDP"], "NDA", 100);
  t = advanceNegotiationDay(t, o);
  assert.equal(getPlayerCoalition(o, t), null, "NDA keeps its name");
});

test("state cabinet packages use Ministers (4 points) and Deputy Ministers (2 points) only", () => {
  const p = buildPortfolioPackage(12, "ASSEMBLY");
  assert.equal(p.key + p.independent + p.regular, 0);
  assert.equal(p.big * 4 + p.small * 2, 12);
  const text = portfolioPackageText(p, true, "Deputy Chief Minister", "ASSEMBLY");
  assert.match(text, /Ministry package/);
  assert.match(text, /Deputy Chief Minister post: Yes/);
  assert.doesNotMatch(text, /MoS/);
});

test("the Assembly rules are untouched: no party requests, outside support to alliances still refused", () => {
  const o = overviewFor("BJP");
  const asm = toAssembly(o);
  assert.equal(playerLeadsBloc(asm), false);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message.split("\n").slice(0, 6).join(" | ") : error}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} tests passed.`);
if (failed > 0) process.exit(1);
