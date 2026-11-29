// Builds src/data/lok-sabha-segments-2024.json: for every Lok Sabha seat, the polling stations of each of its
// assembly segments. The Lok Sabha counting rounds are worked out per segment (see src/lib/lok-sabha-counting-rounds.ts).
// Run after changing an assembly constituency list: node scripts/build-lok-sabha-segments.mjs
import { readFileSync, writeFileSync } from "node:fs";

const MAX_VOTERS_PER_STATION = 2000;
const read = (p) => JSON.parse(readFileSync(new URL(`../src/data/${p}`, import.meta.url), "utf8")).constituencies;
const assembly = read("assembly-constituencies-2024.json");
const seats = read("lok-sabha-constituencies-2024.json");
const key = (state, name) => `${state}|${name.toLowerCase().replace(/\((sc|st)\)/g, "").replace(/[^a-z0-9]/g, "")}`;
const byKey = new Map(seats.map((s) => [key(s.state, s.name), s.id]));
const out = {};
for (const a of assembly) {
  const id = byKey.get(key(a.state, a.parentParliamentaryConstituency));
  if (!id) throw new Error(`No Lok Sabha seat for ${a.name} (${a.state}, ${a.parentParliamentaryConstituency})`);
  (out[id] ??= []).push(Math.max(1, Math.ceil(a.registeredElectors / MAX_VOTERS_PER_STATION)));
}
const ordered = Object.fromEntries(seats.filter((s) => out[s.id]).map((s) => [s.id, out[s.id]]));
writeFileSync(new URL("../src/data/lok-sabha-segments-2024.json", import.meta.url), JSON.stringify(ordered));
console.log(`${Object.keys(ordered).length} of ${seats.length} Lok Sabha seats have assembly segments (the rest count as one segment).`);
