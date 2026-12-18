/**
 * End-to-end check of both game types, engines only: create a game, campaign, vote, count, form a government,
 * seat the House and build the cabinet, with invariants checked at every stage.
 *   Assembly: every state and Union territory, three different player parties each.
 *   Lok Sabha: three different players and alliance choices.
 * Run with:  npx tsx scripts/test-e2e.ts
 */
import assert from "node:assert/strict";
import { ACTIONS, mulberry32, newGame, playFullCampaign, states } from "./lib/assembly-fixtures";
import { lockCampaignForVoting } from "@/engine/assembly/campaign-engine";
import { getEligiblePartyIdsForState, getPartyStrength } from "@/engine/assembly/election-field";
import { getAssemblyGovernmentOutcome, runAssemblyVoting } from "@/engine/assembly/voting-engine";
import {
  advanceNegotiationDay as advanceAssembly,
  buildAssemblyNegotiationOverview,
  buildHouseSeating as buildAssemblyHouse,
  recordMajorityWithoutNegotiation as recordAssemblyMajority,
  type NegotiationSave,
} from "@/engine/assembly/negotiation-engine";
import { applyNegotiationToOutcome } from "@/engine/assembly/government";
import { autoAllocateMinistries, createAssemblyCabinet, validateCabinet } from "@/engine/assembly/cabinet-engine";
import { createLokSabhaGame, randomlyAllocateSeats } from "@/engine/lok-sabha/game-engine";
import {
  acknowledgeCampaignEvent,
  completeCampaignWeek,
  continueToNextCampaignWeek,
  createLokSabhaCampaignSave,
  lockCampaignForVoting as lockLokSabha,
  queuePlayerCampaignAction,
} from "@/engine/lok-sabha/campaign-engine";
import { createVotingSave, getVotingSchedule, runVotingPhase } from "@/engine/lok-sabha/voting-engine";
import {
  advanceNegotiationDay as advanceLokSabha,
  buildHouseSeating as buildLokSabhaHouse,
  buildNegotiationOverview,
  recordMajorityWithoutNegotiation as recordLokSabhaMajority,
} from "@/engine/lok-sabha/negotiation-engine";
import type { VotingConstituencyResult } from "@/types/lok-sabha/voting";

Math.random = mulberry32(11);
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};
(globalThis as unknown as { localStorage: unknown }).localStorage = (globalThis as unknown as { window: { localStorage: unknown } }).window.localStorage;

function checkSeat(r: VotingConstituencyResult, label: string) {
  const parties = Object.entries(r.partyVotes);
  const sum = parties.reduce((n, [, v]) => n + v, 0);
  assert.ok(r.turnoutRate > 0 && r.turnoutRate <= 1, `${label}: turnout in range`);
  assert.ok(r.totalVotes <= r.registeredElectors, `${label}: votes within electors`);
  assert.equal(sum + r.notaVotes, r.totalVotes, `${label}: party votes + NOTA = total votes`);
  assert.ok(parties.every(([, v]) => v >= 0 && Number.isInteger(v)), `${label}: whole, non-negative votes`);
  const top = Math.max(...parties.map(([, v]) => v));
  assert.equal(r.partyVotes[r.winnerPartyId], top, `${label}: the winner has the most votes`);
}

/** No two blocs in the House share a name, and every party sits once: a party that leaves its front for the vote is renamed. */
function assertDistinctBlocs(house: { blocs: Array<{ name: string; side: string; parties: Array<{ partyId: string }> }> } | null, label: string) {
  if (!house) return;
  const names = house.blocs.map((bloc) => bloc.name);
  const detail = house.blocs.map((bloc) => `${bloc.name}[${bloc.parties.map((party) => party.partyId).join(",")}]`).join(" | ");
  assert.equal(new Set(names).size, names.length, `${label}: two blocs share a name (${detail})`);
  const ids = house.blocs.flatMap((bloc) => bloc.parties.map((party) => party.partyId));
  assert.equal(new Set(ids).size, ids.length, `${label}: a party is seated twice`);
}

// ------------------------------------------------------------------ Assembly
let runs = 0, majorities = 0, hung = 0, governments = 0, houses = 0, cabinets = 0;
for (const stateData of states) {
  const eligible = [...getEligiblePartyIdsForState(stateData.state)].sort((a, b) => (getPartyStrength(b, stateData.state) ?? 0) - (getPartyStrength(a, stateData.state) ?? 0));
  const players = [...new Set([eligible[0], eligible[Math.floor(eligible.length / 2)], eligible[eligible.length - 1]])];
  for (const player of players) {
    const label = `${stateData.state}/${player}`;
    store.clear();
    const game = newGame(stateData, false, player);
    assert.equal(game.playerPartyId, player, `${label}: player chosen`);
    const voting = runAssemblyVoting(game, lockCampaignForVoting(playFullCampaign(game)));
    assert.equal(voting.results.length, game.totalConstituencies, `${label}: every seat is counted`);
    voting.results.forEach((r) => checkSeat(r, label));
    const outcome = getAssemblyGovernmentOutcome(game, voting);
    const overview = buildAssemblyNegotiationOverview(game, voting, 0);
    assert.equal(overview.partyRows.reduce((n, row) => n + row.seats, 0), game.totalConstituencies, `${label}: seats add up`);
    let save: NegotiationSave | null;
    if (overview.triggerNegotiations) {
      hung += 1;
      assert.equal(outcome.status, "HUNG", `${label}: talks only for a hung House`);
      save = { schemaVersion: 1, gameId: game.gameId, kind: "ASSEMBLY", day: 1, offers: [], completed: false, updatedAt: "" };
      let steps = 0;
      while (!save.completed) {
        save = advanceAssembly(save, overview);
        assert.ok(++steps <= overview.rules.totalDays + 1, `${label}: talks close in time`);
      }
    } else {
      majorities += 1;
      assert.equal(outcome.status, "MAJORITY", `${label}: a clear majority needs no talks`);
      save = recordAssemblyMajority(game.gameId, overview);
      assert.ok(save?.outcome, `${label}: the majority is recorded`);
    }
    if (save?.majoritySnapshot || (save?.outcome && save.outcome.kind !== "HUNG_PARLIAMENT")) {
      governments += 1;
      const test = save!.outcome?.floorTests.find((t) => t.blocId === save!.winningBlocId);
      if (test) assert.ok(test.passed, `${label}: a bloc that lost its floor test cannot form the government`);
      const effective = applyNegotiationToOutcome(game, outcome, save!);
      assert.equal(effective.status, "MAJORITY", `${label}: government formed`);
      const house = save!.outcome?.house ?? buildAssemblyHouse(overview, save!);
      assert.ok(house, `${label}: the House can be seated`);
      assertDistinctBlocs(buildAssemblyHouse(overview, save!), label);
      houses += 1;
      const cabinet = createAssemblyCabinet(game.gameId, effective);
      assert.ok(validateCabinet({ ...cabinet, assignments: autoAllocateMinistries(cabinet.parties), confirmed: true }).ok, `${label}: valid cabinet`);
      cabinets += 1;
    }
    runs += 1;
  }
}
console.log(`ok - Assembly: ${runs} games over ${states.length} states/UTs: ${majorities} clear majorities, ${hung} hung; ${governments} governments, ${houses} Houses, ${cabinets} cabinets`);

// ------------------------------------------------------------------ Lok Sabha
const script = ACTIONS.slice(0, 4);
const lokCases: Array<[string, "NDA" | "INDIA" | "Independent"]> = [["BJP", "NDA"], ["INC", "INDIA"], ["AAP", "Independent"]];
for (const [player, choice] of lokCases) {
  const label = `Lok Sabha ${player}/${choice}`;
  store.clear();
  let game = randomlyAllocateSeats(createLokSabhaGame({ playerPartyId: player, allianceChoice: choice }));
  let campaign = createLokSabhaCampaignSave(game, Math.random);
  const stateNames = [...new Set(game.constituencies.filter((c) => c.allocations.some((x) => x.partyId === player)).map((c) => c.state))].slice(0, 4);
  assert.ok(stateNames.length > 0, `${label}: the player contests somewhere`);
  for (let week = 1; week <= 12; week += 1) {
    script.forEach((action, i) => { campaign = queuePlayerCampaignAction(campaign, game, action as never, stateNames[i % stateNames.length]); });
    campaign = completeCampaignWeek(campaign, game);
    if (week < 12) {
      for (const event of campaign.activeEvents) if (event.priority === "CRITICAL" && !event.acknowledged) campaign = acknowledgeCampaignEvent(campaign, event.id);
      campaign = continueToNextCampaignWeek(campaign);
    }
  }
  campaign = lockLokSabha(campaign);
  let voting = createVotingSave(game);
  for (let phase = 1; phase <= getVotingSchedule().phaseCount; phase += 1) voting = runVotingPhase(game, campaign, voting);
  assert.equal(voting.status, "COMPLETED", `${label}: polling finished`);
  const results = voting.phaseResults.flatMap((p) => p.constituencyResults);
  assert.equal(results.length, game.constituencies.length, `${label}: every seat is counted`);
  results.forEach((r) => checkSeat(r, label));
  const overview = buildNegotiationOverview(game, voting);
  assert.equal(overview.partyRows.reduce((n, row) => n + row.seats, 0), results.length, `${label}: seats add up`);
  let save;
  if (overview.triggerNegotiations) {
    save = { schemaVersion: 1 as const, gameId: game.gameId, day: 1, offers: [], completed: false, updatedAt: "" };
    let steps = 0;
    while (!save.completed) { save = advanceLokSabha(save, overview); assert.ok(++steps <= overview.rules.totalDays + 1, `${label}: talks close in time`); }
  } else {
    save = recordLokSabhaMajority(game.gameId, overview);
  }
  const governed = save?.majoritySnapshot || (save?.outcome && save.outcome.kind !== "HUNG_PARLIAMENT");
  const lsTest = save?.outcome?.floorTests.find((t: { blocId: string; passed: boolean }) => t.blocId === save?.winningBlocId);
  if (governed && lsTest) assert.ok(lsTest.passed, `${label}: a bloc that lost its floor test cannot form the government`);
    if (governed) assert.ok(save!.outcome?.house ?? buildLokSabhaHouse(overview, save!), `${label}: the House can be seated`);
    if (governed) assertDistinctBlocs(buildLokSabhaHouse(overview, save!), label);
  console.log(`ok - ${label}: ${results.length} seats, ${overview.triggerNegotiations ? "talks needed" : "clear majority"}, ${governed ? "government formed" : "hung"}`);
}
