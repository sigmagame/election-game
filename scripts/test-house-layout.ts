import { layoutHouseBlocks, type HouseLayoutParty, type HouseSideKey } from "../src/lib/house-block-layout";

let fails = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { fails += 1; console.log("FAIL", msg); } };
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function randomHouse(total: number): HouseLayoutParty[] {
  const out: HouseLayoutParty[] = [];
  let left = total;
  let n = 0;
  const sides: HouseSideKey[] = ["GOVERNMENT", "GOVERNMENT", "OUTSIDE", "OPPOSITION", "OPPOSITION", "OTHERS", "NEUTRAL"];
  while (left > 0) {
    const big = n < 2 ? 0.2 + rnd() * 0.3 : rnd() * 0.12;
    const seats = Math.max(1, Math.min(left, Math.round(total * big)));
    out.push({ id: `P${n}`, seats, side: n === 0 ? "GOVERNMENT" : n === 1 ? "OPPOSITION" : sides[Math.floor(rnd() * sides.length)] });
    left -= seats;
    n += 1;
  }
  return out;
}

for (const total of [30, 40, 60, 90, 120, 175, 234, 294, 403, 543]) {
  for (let t = 0; t < 120; t += 1) {
    const parties = randomHouse(total);
    const head = parties.find((p) => p.side === "GOVERNMENT")?.id;
    const r = layoutHouseBlocks(parties, head);
    check(r.seats.length === total, `${total}: seat count ${r.seats.length}`);
    const count = new Map<string, number>();
    r.seats.forEach((s) => count.set(s.partyId, (count.get(s.partyId) ?? 0) + 1));
    for (const p of parties) check(count.get(p.id) === p.seats, `${total}: ${p.id} has ${count.get(p.id)} of ${p.seats}`);
    for (const p of parties) {
      const i = r.leaders.get(p.id);
      check(i !== undefined && r.seats[i].partyId === p.id, `${total}: leader of ${p.id}`);
      if (i !== undefined) {
        const front = Math.min(...r.seats.filter((s) => s.partyId === p.id).map((s) => s.row));
        check(r.seats[i].row === front, `${total}: leader of ${p.id} not in its front-most row`);
      }
    }
    const used = new Set(r.leaders.values());
    check(used.size === r.leaders.size, `${total}: two leaders share a seat`);
  }
}
// the real-size case: BJP 240 + allies, INC 99 ...
const sample: HouseLayoutParty[] = [
  { id: "BJP", seats: 240, side: "GOVERNMENT" }, { id: "TDP", seats: 16, side: "GOVERNMENT" }, { id: "JD(U)", seats: 12, side: "GOVERNMENT" },
  { id: "SHS", seats: 7, side: "GOVERNMENT" }, { id: "INC", seats: 99, side: "OPPOSITION" }, { id: "SP", seats: 37, side: "OPPOSITION" },
  { id: "AITC", seats: 29, side: "OPPOSITION" }, { id: "DMK", seats: 22, side: "OPPOSITION" }, { id: "YSRCP", seats: 4, side: "OTHERS" },
];
const rest = 543 - sample.reduce((n, p) => n + p.seats, 0);
sample.push({ id: "REST", seats: rest, side: "OPPOSITION" });
const s = layoutHouseBlocks(sample, "BJP");
const bjp = s.seats[s.leaders.get("BJP") as number];
const inc = s.seats[s.leaders.get("INC") as number];
check(bjp.block === 5 && bjp.row === 0, "BJP leader in A, front row");
check(inc.block === 0 && inc.row === 0, "INC leader in F, front row");
check(s.seats.filter((x) => x.partyId === "BJP" && x.block === 5).length === 96, "BJP fills block A");
// deputy: from the head party it sits right next to the head's leader; from another party it is that party's leader
const d1 = layoutHouseBlocks(sample, "BJP", "BJP");
const h = d1.seats[d1.leaders.get("BJP") as number];
const dep = d1.seats[d1.deputy as number];
check(d1.deputy !== undefined && dep.partyId === "BJP" && dep.row === h.row && dep.block === h.block && dep.th > h.th, "same-party deputy sits next to the head leader");
const d2 = layoutHouseBlocks(sample, "BJP", "TDP");
check(d2.deputy === d2.leaders.get("TDP"), "other-party deputy is that party's leader");
check(layoutHouseBlocks(sample, "BJP").deputy === undefined, "no deputy unless named");
console.log(fails ? `${fails} failures` : "house layout: all checks passed");
process.exit(fails ? 1 : 0);
