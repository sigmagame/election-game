import assert from "node:assert/strict";
import {
  DEPUTY_COUNT, MINISTER_COUNT, MINISTER_POSTS, assignPromisedDeputies, autoAllocateMinistries, autoAssignDeputies,
  buildCabinetParties, negotiatedAssemblyTerms, validateCabinet, type AssemblyCabinetSave,
} from "../src/engine/assembly-cabinet-engine";

const offer = (id: string, target: string, terms: string) => ({ id, status: "ACCEPTED", arrangement: "JOIN", terms, targetPartyIds: [target] });
const seats = { CM: 70, A: 30, B: 24, C: 16 };
const promised = negotiatedAssemblyTerms(
  { offers: [
    offer("OFFER-1", "A", "Ministry package: 3 Ministers; 3 Deputy Ministers. Portfolio value: 18 points."),
    offer("OFFER-2", "B", "Ministry package: 5 Ministers; 0 Deputy Ministers. Portfolio value: 20 points."),
  ] }, "CM");
assert.deepEqual(promised.A, { ministers: 3, deputies: 3 });

const parties = buildCabinetParties(seats, 140, false, promised);
const by = Object.fromEntries(parties.map((p) => [p.partyId, p]));
assert.equal(by.A.entitlement, 12); assert.equal(by.B.entitlement, 20);
assert.equal(parties.reduce((n, p) => n + p.entitlement, 0), 140);
assert.ok(by.CM.entitlement > 0 && by.C.entitlement >= 4 && !by.CM.negotiated && !by.C.negotiated);

const ministers = autoAllocateMinistries(parties);
assert.equal(ministers.length, MINISTER_COUNT);
const count = (id: string, a = ministers) => a.filter((x) => x.partyId === id).length;
assert.equal(count("A"), 3); assert.equal(count("B"), 5);

const withDeputies = assignPromisedDeputies(parties, ministers);
const deputies = (id: string) => withDeputies.filter((x) => x.partyId === id && x.ministryId >= 100).length;
assert.equal(deputies("A"), 3); assert.equal(deputies("B"), 0); assert.equal(deputies("CM"), 0); assert.equal(deputies("C"), 0);

const save = (assignments: AssemblyCabinetSave["assignments"]): AssemblyCabinetSave => ({
  schemaVersion: 3, gameId: "g", groupName: "x", chiefMinisterPartyId: "CM", totalPoints: 140, parties, assignments,
  autoAllocated: false, confirmed: false, deputyChiefMinisterPartyId: null, deputyCmDecided: true, updatedAt: "",
});
assert.equal(validateCabinet(save(withDeputies)).ok, true, "promised deputies and unassigned optional deputies are valid");
assert.deepEqual(validateCabinet(save(ministers)).unmetPromisePartyIds, ["A"], "missing promised deputies are flagged");
const tooMany = [...withDeputies, { ministryId: 107, partyId: "B" }, { ministryId: 106, partyId: "B" }].filter((x, i, a) => a.findIndex((y) => y.ministryId === x.ministryId) === i);
assert.ok(validateCabinet(save(tooMany)).overDeputyRoomPartyIds.includes("B"), "no deputy beyond the promise for a promised party");

// AI governments: promised deputies first, the rest follow their ministry's holder (not promised parties).
const ai = autoAssignDeputies(parties, ministers);
assert.equal(ai.filter((x) => x.partyId === "A" && x.ministryId >= 100).length, 3);
assert.ok(ai.filter((x) => x.ministryId >= 100).length <= DEPUTY_COUNT);

// A deal asking more than the cabinet can give is clamped so every other party keeps a Minister.
const greedy = buildCabinetParties(seats, 140, false, { A: { ministers: 40, deputies: 0 } });
assert.ok(greedy.every((p) => p.entitlement >= 4) && greedy.reduce((n, p) => n + p.entitlement, 0) === 140);
assert.equal(MINISTER_POSTS.length, 35);
console.log("assembly cabinet posts: all checks passed");
