
import fs from "node:fs";
import path from "node:path";
import alignmentRulesData from "../src/data/party-alignment-rules.json" with { type: "json" };

const dataFolder = path.join(process.cwd(), "src", "data");

function loadJSON(filename) {
  const filePath = path.join(dataFolder, filename);

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filename}`);
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }

  console.log(`PASS: ${message}`);
}

try {
  console.log("\n--- ELECTION GAME DATA VALIDATION ---\n");

  // 1. Parties
  const partyData = loadJSON("parties.json");
  const partyIds = partyData.parties.map((party) => party.id);
  const uniquePartyIds = new Set(partyIds);

  check(
    partyData.totalParties === 43,
    "Party total is 43"
  );

  check(
    partyIds.length === 43 && uniquePartyIds.size === 43,
    "All 43 party IDs are unique"
  );

  // 2. Alliances
  const allianceData = loadJSON("alliances.json");
  const allianceIds = new Set();
  const membershipIds = [];

  check(
    allianceData.alliances.length === 2,
    "Exactly two predefined alliances exist"
  );

  for (const alliance of allianceData.alliances) {
    allianceIds.add(alliance.id);

    check(
      alliance.corePartyIds.length === 11,
      `${alliance.name} contains 11 core parties`
    );

    for (const partyId of alliance.corePartyIds) {
      check(
        uniquePartyIds.has(partyId),
        `${partyId} exists in the master party list`
      );

      membershipIds.push(partyId);
    }
  }

  check(
    allianceIds.has("NDA") && allianceIds.has("INDIA"),
    "NDA and INDIA alliance IDs exist"
  );

  check(
    new Set(membershipIds).size === membershipIds.length,
    "No party belongs to both predefined alliances"
  );

  // 3. Union ministries
  const unionData = loadJSON("union-ministries.json");
  const unionMinistries = unionData.categories.flatMap(
    (category) => category.ministries
  );

  // Cabinet ministries carry no explicit role; MoS entries are tagged.
  const cabinetMinistries = unionMinistries.filter((item) => !item.role || item.role === "CABINET");
  const regularMoS = unionMinistries.filter((item) => item.role === "REGULAR_MOS");
  const independentChargeMoS = unionMinistries.filter((item) => item.role === "MOS_INDEPENDENT_CHARGE");

  check(
    cabinetMinistries.length === 46 &&
      unionData.totalMinistries === 46,
    "Union Government contains 46 Cabinet ministries"
  );

  check(
    regularMoS.length === 8 && independentChargeMoS.length === 8,
    "Union Government contains 8 regular MoS and 8 MoS (Independent Charge)"
  );

  check(
    unionMinistries.length === 62 &&
      unionData.totalPortfolioPositions === 62,
    "Union Government contains 62 total portfolio positions"
  );

  check(
    new Set(unionMinistries.map((item) => item.id)).size === 62,
    "Union ministry IDs are unique"
  );

  // 4. State ministries (a flat list; each post has a minister and a deputy)
  const stateData = loadJSON("state-ministries.json");
  const stateMinistries = stateData.ministries;

  check(
    Array.isArray(stateMinistries) &&
      stateMinistries.length === stateData.totalMinisters,
    `State Government list holds ${stateData.totalMinisters} ministries`
  );

  check(
    new Set(stateMinistries.map((item) => item.id)).size === stateMinistries.length,
    "State ministry IDs are unique"
  );

  check(
    stateMinistries.filter((item) => item.deputy).length === stateData.totalDeputies,
    `State Government has ${stateData.totalDeputies} deputy posts`
  );

  // 5. Lok Sabha constituencies, polling phases and counting segments
  const lsData = loadJSON("lok-sabha-constituencies-2024.json");
  const lsSeats = lsData.constituencies;
  const lsIds = new Set(lsSeats.map((seat) => seat.id));

  check(lsSeats.length === 543 && lsIds.size === 543, "543 Lok Sabha constituencies with unique IDs");
  check(
    lsSeats.every((seat) => Number.isFinite(seat.registeredElectors) && seat.registeredElectors > 0),
    "Every Lok Sabha seat has a registered electors count"
  );
  check(
    !lsSeats.some((seat) => /nct of delhi/i.test(`${seat.state} ${seat.id}`)),
    'Delhi is named "Delhi", never "NCT of Delhi"'
  );

  const schedule = loadJSON("lok-sabha-voting-phase-schedule.json");
  const scheduled = schedule.phases.flatMap((phase) => phase.regions.flatMap((region) => region.constituencyIds));
  check(
    scheduled.length === 543 && new Set(scheduled).size === 543 && scheduled.every((id) => lsIds.has(id)),
    "Every Lok Sabha seat is scheduled in exactly one polling phase"
  );
  check(
    schedule.phases.every((phase) => phase.constituencyCount === phase.regions.reduce((sum, region) => sum + region.constituencyIds.length, 0)),
    "Each polling phase count equals its listed seats"
  );

  const segments = loadJSON("lok-sabha-segments-2024.json");
  const segmentIds = Object.keys(segments);
  check(segmentIds.every((id) => lsIds.has(id)), "Every counting-segment entry belongs to a Lok Sabha seat");
  check(
    segmentIds.every((id) => segments[id].length > 0 && segments[id].every((n) => Number.isInteger(n) && n > 0)),
    "Every counting segment has a positive whole number of polling stations"
  );

  // 6. Assembly constituencies and regions
  const acData = loadJSON("assembly-constituencies-2024.json");
  const acSeats = acData.constituencies;
  const acIds = new Set(acSeats.map((seat) => seat.id));

  check(acSeats.length === 4123 && acIds.size === 4123, "4,123 assembly constituencies with unique IDs");
  check(
    !acSeats.some((seat) => /nct of delhi/i.test(`${seat.state} ${seat.id}`)),
    'No assembly seat uses the old "NCT of Delhi" name'
  );

  const regionData = loadJSON("assembly-regions-2024.json");
  const regionIds = [];
  for (const state of regionData.states) {
    for (const region of state.regions) {
      check(
        region.constituencyCount === region.constituencyIds.length,
        `${state.state} · ${region.name}: count ${region.constituencyCount} matches its list`
      );
      regionIds.push(...region.constituencyIds);
    }
  }
  check(
    regionIds.length === 4123 && new Set(regionIds).size === 4123 && regionIds.every((id) => acIds.has(id)),
    "Every assembly seat sits in exactly one region"
  );

  // 7. Map shapes. Sikkim Sangha is deliberately drawn as no shape.
  const NO_SHAPE_BY_CHOICE = new Set(["ac-sikkim-sangha-sikkim"]);
  const nationMap = loadJSON(path.join("maps", "india-constituencies.json"));
  check(
    lsSeats.every((seat) => nationMap.items[seat.id]) && Object.keys(nationMap.items).length === 543,
    "The nation map has a shape for each of the 543 Lok Sabha seats"
  );

  const assemblyMapIds = new Set();
  for (const state of regionData.states) {
    const stateMap = loadJSON(path.join("maps", "assembly", `${state.stateId}.json`));
    Object.keys(stateMap.items).forEach((id) => assemblyMapIds.add(id));
  }
  const unmapped = [...acIds].filter((id) => !assemblyMapIds.has(id) && !NO_SHAPE_BY_CHOICE.has(id));
  check(
    unmapped.length === 0,
    `Every assembly seat has a map shape${unmapped.length ? ` (missing: ${unmapped.slice(0, 5).join(", ")})` : ""}`
  );
  check(
    [...assemblyMapIds].every((id) => acIds.has(id)),
    "Every assembly map shape belongs to a known seat"
  );

  // Validate party alignment rules
const validAlignments = ["NDA", "INDIA", "INDEPENDENT", "CUSTOM"];

const alignmentRules = alignmentRulesData.rules;

if (!Array.isArray(alignmentRules)) {
  throw new Error("Alignment rules must be an array.");
}

const alignmentPartyIds = alignmentRules.flatMap(rule => rule.partyIds);

if (new Set(alignmentPartyIds).size !== alignmentPartyIds.length) {
  throw new Error("Duplicate party IDs found in alignment rules.");
}

for (const rule of alignmentRules) {
  if (!Array.isArray(rule.partyIds) || !Array.isArray(rule.eligibleAlignments)) {
    throw new Error("Each alignment rule must contain partyIds and eligibleAlignments arrays.");
  }

  for (const partyId of rule.partyIds) {
    if (!partyData.parties.some(party => party.id === partyId)) {
      throw new Error(`Unknown party ID in alignment rules: ${partyId}`);
    }
  }

  for (const alignment of rule.eligibleAlignments) {
    if (!validAlignments.includes(alignment)) {
      throw new Error(`Invalid alignment "${alignment}" in party alignment rules.`);
    }
  }
}

const expectedGroupSizes = [11, 2, 8];
const actualGroupSizes = alignmentRules.map(rule => rule.partyIds.length);

if (JSON.stringify(actualGroupSizes) !== JSON.stringify(expectedGroupSizes)) {
  throw new Error(
    `Expected alignment group sizes ${expectedGroupSizes.join(", ")}, got ${actualGroupSizes.join(", ")}.`
  );
}

console.log("Party alignment rules: 21 parties validated.");

  console.log("\nALL VALIDATION CHECKS COMPLETED SUCCESSFULLY!");
} catch (error) {
  console.error("\nVALIDATION FAILED:");
  console.error(error.message);
  process.exitCode = 1;
}
