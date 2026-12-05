/** Ministry limits: 15% of the Assembly (min 12), 10% for Delhi and J&K, six for Puducherry. Run: npx tsx scripts/test-ministry-cap.ts */
import assert from "node:assert/strict";
import {
  autoAllocateMinistries, autoAssignDeputies, createAssemblyCabinet, ministryCap, ministryProfile, validateCabinet,
  profileOfSave, toggleMinistrySelection, cabinetRequirement,
} from "@/engine/assembly-cabinet-engine";
import { assemblyNegotiationRules, postsLeft } from "@/engine/lok-sabha-negotiation-engine";

const SEATS: Record<string, number> = {
  Puducherry: 30, Sikkim: 32, Goa: 40, "Arunachal Pradesh": 60, "Himachal Pradesh": 68, Uttarakhand: 70, Delhi: 70, Jharkhand: 81,
  Haryana: 90, "Jammu and Kashmir": 90, Punjab: 117, "Andhra Pradesh": 175, Karnataka: 224, "Tamil Nadu": 234, Bihar: 243,
  "West Bengal": 294, "Uttar Pradesh": 403,
};
const expected: Record<string, number> = {
  Puducherry: 6, Sikkim: 12, Goa: 12, "Arunachal Pradesh": 12, "Himachal Pradesh": 12, Uttarakhand: 12, Delhi: 7, Jharkhand: 12,
  Haryana: 13, "Jammu and Kashmir": 9, Punjab: 17, "Andhra Pradesh": 26, Karnataka: 33, "Tamil Nadu": 35, Bihar: 36,
  "West Bengal": 44, "Uttar Pradesh": 60,
};
for (const [state, seats] of Object.entries(SEATS)) {
  const { cap } = ministryCap(seats, state);
  assert.equal(cap, expected[state], `${state} cap`);
  const p = ministryProfile(seats, state);
  assert.ok(p.ministerCount + p.deputyCount <= cap, `${state}: ministers and deputies stay inside the cap`);
  assert.ok(p.ministerCount >= 1 && p.deputyCount >= 1, `${state}: has ministers and a deputy`);
  assert.ok(p.deputyPosts.every((d) => p.ministerPosts.some((m) => m.ministryId === d.ministryId)), `${state}: deputies sit under kept ministries`);
  const rules = assemblyNegotiationRules(seats, state, 0);
  assert.equal(rules.maxMinisters, p.ministerCount);
  assert.equal(postsLeft([], "ASSEMBLY", rules).big, p.ministerCount - 1, `${state}: negotiation limit`);

  // A cabinet for a ruling group of 1..8 parties is valid and fills every post.
  for (let n = 1; n <= 8; n += 1) {
    const partySeats: Record<string, number> = {};
    for (let i = 0; i < n; i += 1) partySeats[`P${i}`] = Math.max(1, Math.round((seats * 0.6) / (i + 1.5)));
    const outcome = { rulingGroup: { name: "G", partySeats }, chiefMinisterPartyId: "P0" } as never;
    const cabinet = createAssemblyCabinet("g", outcome, null, {}, { totalSeats: seats, state });
    const prof = profileOfSave(cabinet);
    const ministers = autoAllocateMinistries(cabinet.parties, prof.ministerPosts);
    const full = { ...cabinet, assignments: autoAssignDeputies(cabinet.parties, ministers, prof) };
    const v = validateCabinet(full);
    assert.ok(v.ok, `${state}, ${n} parties: ${JSON.stringify(v)}`);
    assert.equal(full.assignments.filter((a) => a.ministryId < 100).length, prof.ministerCount);
    assert.ok(full.assignments.length <= cap, `${state}, ${n} parties: ${full.assignments.length} posts exceed the cap ${cap}`);
  }
}
// The player picks which ministries form the cabinet, within the legal limit.
{
  const outcome = { rulingGroup: { name: "G", partySeats: { A: 60, B: 40, C: 20 } }, chiefMinisterPartyId: "A" } as never;
  let cab = createAssemblyCabinet("g", outcome, null, {}, { totalSeats: 175, state: "Andhra Pradesh" });
  const need = cabinetRequirement(cab);
  assert.equal(need.ministers + need.deputies, 26);
  assert.equal(profileOfSave(cab).ministerPosts.length, need.ministers);
  assert.throws(() => toggleMinistrySelection(cab, 30), /full/, "no more than the limit can be picked");
  cab = toggleMinistrySelection(cab, 1);
  assert.equal(validateCabinet(cab).ministriesToPick, 1, "dropping a ministry leaves one to pick");
  assert.equal(validateCabinet(cab).ok, false);
  cab = toggleMinistrySelection(cab, 30);
  const prof = profileOfSave(cab);
  assert.ok(prof.ministerPosts.some((m) => m.id === 30) && !prof.ministerPosts.some((m) => m.id === 1), "the pick replaced Home with Endowment");
  assert.ok(!prof.deputyPosts.some((d) => d.ministryId === 1), "the deputy of a dropped ministry goes with it");
  const ministers = autoAllocateMinistries(cab.parties, prof.ministerPosts);
  const full = { ...cab, assignments: autoAssignDeputies(cab.parties, ministers, prof) };
  assert.equal(validateCabinet(full).ok, true, JSON.stringify(validateCabinet(full)));
  assert.ok(full.assignments.filter((a) => a.ministryId >= 100).length <= need.deputies);
}
console.log("ok - ministry caps, cabinets and negotiation limits for", Object.keys(SEATS).length, "states");
