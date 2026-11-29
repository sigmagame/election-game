import * as ls from "../src/lib/lok-sabha-counting-rounds";
import * as ac from "../src/lib/assembly-counting-rounds";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}`); };

check("2,000 voters is one station", ls.pollingStationsFor(2000) === 1 && ac.pollingStationsFor(2000) === 1);
check("2,001 voters needs two stations", ls.pollingStationsFor(2001) === 2);
check("15 stations per round in both elections", ls.STATIONS_PER_ROUND === 15 && ac.STATIONS_PER_ROUND === 15);
check("rounds always round up (AC 211 stations -> 15)", ac.roundsFor(211) === 15 && ac.roundsFor(210) === 14);
check("rounds always round up (LS segment: 16 stations -> 2, 15 -> 1)", ls.roundsFor(16) === 2 && ls.roundsFor(15) === 1);
check("no upper limit on rounds", ac.roundsFor(5000) === 334 && ls.roundsFor(5000) === 334);
check("Sahibabad: 528 stations, 36 rounds", ac.countingPlanFor(1054464).stations === 528 && ac.countingPlanFor(1054464).rounds === 36);

// Lok Sabha: the slowest assembly segment decides, and every round adds the segments' tables together.
const seg = ls.countingPlanFor(0, [31, 15, 10]);
check("LS segments [31,15,10]: 3 rounds, 56 stations", seg.rounds === 3 && seg.stations === 56);
check("LS segments: stations per round [40,15,1]", JSON.stringify(seg.stationsInRound) === JSON.stringify([40, 15, 1]));
check("LS without segments counts as one segment", ls.countingPlanFor(30000).rounds === 1 && ls.countingPlanFor(30001).rounds === 2);

for (const [name, mod] of [["LS", ls], ["AC", ac]] as const) {
  const plans = mod.buildCountingPlans();
  const list = Object.values(plans);
  check(`${name}: every plan's rounds add up to its stations`, list.every((p) => p.stationsInRound.reduce((a, b) => a + b, 0) === p.stations && p.stationsInRound.length === p.rounds));
  check(`${name}: every seat has at least 1 round and every round counts something`, list.every((p) => p.rounds >= 1 && p.stationsInRound.every((n) => n >= 1)));
  const sorted = list.map((p) => p.rounds).sort((a, b) => a - b);
  console.log(`${name}: ${list.length} seats · rounds min ${sorted[0]} · median ${sorted[Math.floor(sorted.length / 2)]} · max ${mod.longestCount(plans)}`);
}
process.exit(failed ? 1 : 0);
