/**
 * Block seating for the House panel, modelled on the real Lok Sabha chamber: six blocks (F E D C B A, left to right as seen
 * from the Speaker) on a semicircle with gangways between them. The government sits in A, B, C (A is the outer end), the
 * opposition in F, E, D (F is the outer end). Row 1 of every block is the front row.
 *
 * Rules
 *  - The head (PM / CM) party fills blocks from A inward; the Main Opposition party fills from F inward.
 *  - In the block where the head party stops, its allies take the front rows on the gangway side, as wide as their seats
 *    need, smallest at the gangway and largest next to the head party. The rest of that block belongs to the head party.
 *    Allies are picked largest-that-fits into the gap; allies that do not fit sit at the right-hand edge of the next block.
 *  - The opposition fills the free seats from the left, column by column. A party that runs over into the next block takes
 *    the back-left corner of its first column, and a party whose size fills the rest of that column goes in next.
 *  - The Deputy PM / Deputy CM party's leader is marked as the deputy; if the deputy is from the head party, the member right
 *    next to the head's leader is.
 *  - A party's floor leader sits in its front-most seat (left-most on ties). The head party's leader takes the right-most
 *    front-row seat of the House and the Main Opposition leader the left-most. Independents have no leader.
 */
export type HouseSideKey = "GOVERNMENT" | "OUTSIDE" | "OPPOSITION" | "OTHERS" | "NEUTRAL";
export type HouseLayoutParty = { id: string; seats: number; side: HouseSideKey };
export type HouseLayoutSeat = { x: number; y: number; r: number; th: number; row: number; block: number; partyId: string };

export const HOUSE_CX = 380;
export const HOUSE_CY = 396;
export const HOUSE_BLOCKS = ["F", "E", "D", "C", "B", "A"] as const;
const GAP = 0.075;
const SPAN = (Math.PI - 5 * GAP) / 6;
const WEIGHTS = [97, 89, 89, 89, 89, 97];

type Seat = { b: number; row: number; k: number; n: number; th: number; r: number; party: string | null };

function geometry(total: number) {
  const rows = Math.max(3, Math.min(11, Math.round(Math.sqrt(total / 4.5))));
  const r1 = 350;
  const r0 = 175;
  const step = (r1 - r0) / (rows - 1);
  const radii = Array.from({ length: rows }, (_, i) => r0 + step * i);
  const sum = radii.reduce((a, b) => a + b, 0);
  const wSum = WEIGHTS.reduce((a, b) => a + b, 0);
  const sizes = WEIGHTS.map((w) => Math.round((total * w) / wSum));
  let d = total - sizes.reduce((a, b) => a + b, 0);
  for (let i = 0; d !== 0; i = (i + 1) % 6) {
    sizes[i] += Math.sign(d);
    d -= Math.sign(d);
  }
  const seats: Seat[] = [];
  let minArc = Infinity;
  sizes.forEach((size, b) => {
    const a0 = Math.PI - b * (SPAN + GAP);
    const counts = radii.map((r) => Math.max(1, Math.round((size * r) / sum)));
    let df = size - counts.reduce((a, c) => a + c, 0);
    for (let i = rows - 1; df !== 0; i = (i - 1 + rows) % rows) {
      if (df < 0 && counts[i] <= 1) continue;
      counts[i] += Math.sign(df);
      df -= Math.sign(df);
    }
    radii.forEach((r, row) => {
      const n = counts[row];
      for (let k = 0; k < n; k += 1) seats.push({ b, row, k, n, th: a0 - ((k + 0.5) / n) * SPAN, r, party: null });
      if (n > 0) minArc = Math.min(minArc, (r * SPAN) / n);
    });
  });
  const dot = Math.max(2, Math.min(20, 0.4 * Math.min(step, minArc)));
  return { seats, rows, radii, dot, r1, sizes };
}

const byColumn = (x: Seat, y: Seat) => x.k - y.k || x.row - y.row;
const bySlot = (x: Seat, y: Seat) => x.b - y.b || byColumn(x, y);

export function layoutHouseBlocks(parties: HouseLayoutParty[], headId?: string | null, deputyId?: string | null) {
  const list = parties.filter((p) => p.seats > 0);
  const total = list.reduce((n, p) => n + p.seats, 0);
  const { seats, rows, dot, r1, sizes } = geometry(total);
  const inBlock = (b: number) => seats.filter((s) => s.b === b);
  const give = (ss: Seat[], id: string) => ss.forEach((s) => { s.party = id; });

  // ---- government side: the head party, its allies and parties giving outside support
  const gov = list.filter((p) => p.side === "GOVERNMENT" || p.side === "OUTSIDE");
  const head = gov.find((p) => p.id === headId && p.side === "GOVERNMENT") ?? [...gov.filter((p) => p.side === "GOVERNMENT")].sort((a, b) => b.seats - a.seats)[0] ?? null;
  let allies = gov.filter((p) => p !== head);
  const remnants: HouseLayoutParty[] = [];
  let b = 5;
  let rem = head?.seats ?? 0;
  while (head && b >= 0 && rem >= sizes[b]) {
    give(inBlock(b), head.id);
    rem -= sizes[b];
    b -= 1;
  }
  let overflow = b;
  if (head && rem > 0 && b >= 0) {
    // shared block: allies in the gangway-side front rows, the head party everywhere else
    const gap = sizes[b] - rem;
    let left = gap;
    const picked: HouseLayoutParty[] = [];
    const pool = [...allies];
    const fitLargest = (from: HouseLayoutParty[]) => {
      for (const a of [...from].sort((x, y) => y.seats - x.seats)) {
        if (a.seats <= left) {
          picked.push(a);
          left -= a.seats;
          pool.splice(pool.indexOf(a), 1);
        }
      }
    };
    // government members first; a member too big for what is left is split, the rest sitting right across the gangway
    fitLargest(allies.filter((p) => p.side === "GOVERNMENT"));
    for (const a of [...pool].filter((p) => p.side === "GOVERNMENT").sort((x, y) => y.seats - x.seats)) {
      if (left <= 0) break;
      const part = Math.min(left, a.seats);
      picked.push({ ...a, seats: part });
      left -= part;
      pool.splice(pool.indexOf(a), 1);
      remnants.push({ ...a, seats: a.seats - part });
    }
    fitLargest(allies.filter((p) => p.side !== "GOVERNMENT"));
    allies = pool;
    const w = Math.max(1, Math.round(Math.sqrt(gap / 2)));
    let rr = Math.ceil(gap / w);
    const bs = inBlock(b);
    const region = (r: number) => bs.filter((s) => s.row < r).sort(byColumn);
    while (region(rr).length < gap && rr < rows) rr += 1;
    const cluster = region(rr).slice(0, gap);
    const free = new Set(cluster.slice(0, left));
    let i = left;
    for (const a of picked.sort((x, y) => x.seats - y.seats)) {
      give(cluster.slice(i, i + a.seats), a.id);
      i += a.seats;
    }
    bs.forEach((s) => {
      if (!s.party && !free.has(s)) s.party = head.id;
    });
    overflow = b - 1;
  }
  // allies that did not fit sit at the right-hand edge of the next block, the largest at the edge
  allies = [...remnants.filter((r) => r.seats > 0), ...allies.sort((x, y) => y.seats - x.seats)];
  while (allies.length && overflow >= 0) {
    const free = inBlock(overflow).filter((s) => !s.party);
    const need = Math.min(allies.reduce((n, p) => n + p.seats, 0), free.length);
    const w = Math.max(1, Math.round(Math.sqrt(need / 2)));
    let rr = Math.ceil(need / w);
    const region = (r: number) => free.filter((s) => s.row < r).sort((x, y) => x.n - 1 - x.k - (y.n - 1 - y.k) || x.row - y.row);
    while (region(rr).length < need && rr < rows) rr += 1;
    const cluster = region(rr);
    let i = 0;
    while (allies.length && i + allies[0].seats <= cluster.length) {
      give(cluster.slice(i, i + allies[0].seats), allies[0].id);
      i += allies[0].seats;
      allies.shift();
    }
    if (allies.length) overflow -= 1;
  }

  // ---- opposition: the Main Opposition bloc by size, then the rest by size (independents last)
  const opp = list.filter((p) => p.side !== "GOVERNMENT" && p.side !== "OUTSIDE");
  const main = opp.filter((p) => p.side === "OPPOSITION").sort((x, y) => y.seats - x.seats);
  const rest = opp.filter((p) => p.side !== "OPPOSITION").sort((x, y) => Number(x.id === "IND") - Number(y.id === "IND") || y.seats - x.seats);
  const queue = [...main, ...rest];
  const pool = seats.filter((s) => !s.party).sort(bySlot);
  const taken = new Set<Seat>();
  const freeLeft = () => pool.filter((s) => !taken.has(s));
  const fill = (p: HouseLayoutParty, n: number) => {
    for (const s of pool) {
      if (!n) break;
      if (taken.has(s)) continue;
      taken.add(s);
      s.party = p.id;
      n -= 1;
    }
  };
  while (queue.length) {
    const p = queue.shift() as HouseLayoutParty;
    const open = freeLeft();
    if (!open.length) break;
    const cur = open[0].b;
    const here = open.filter((s) => s.b === cur);
    if (p.seats <= here.length || here.length === open.length) {
      fill(p, p.seats);
      continue;
    }
    // runs over into the next block: finish this block, then take the back-left corner of the next one
    here.forEach((s) => { taken.add(s); s.party = p.id; });
    let n = p.seats - here.length;
    const nb = open.find((s) => s.b !== cur)?.b ?? cur;
    const w = Math.max(1, Math.round(Math.sqrt(n / 2)));
    const corner = open.filter((s) => s.b === nb && s.k < w).sort((x, y) => y.row - x.row || x.k - y.k).slice(0, n);
    corner.forEach((s) => { taken.add(s); s.party = p.id; });
    n -= corner.length;
    if (n > 0) fill(p, n);
    // a party that fills what is left of that first column goes in next
    const column = freeLeft().filter((s) => s.b === nb && s.k === 0).length;
    let best = -1;
    let bestDiff = 2;
    queue.slice(0, 2).forEach((c, j) => {
      const d = Math.abs(c.seats - column);
      if (d <= 1 && d < bestDiff) { bestDiff = d; best = j; }
    });
    if (best > 0) queue.unshift(...queue.splice(best, 1));
  }
  // safety net: any seat or party left over (cannot normally happen) is matched up in seat order
  const owed = new Map(list.map((p) => [p.id, p.seats]));
  seats.forEach((s) => { if (s.party) owed.set(s.party, (owed.get(s.party) ?? 0) - 1); });
  const loose = seats.filter((s) => !s.party).sort(bySlot);
  for (const [id, n] of owed) for (let i = 0; i < n && loose.length; i += 1) (loose.shift() as Seat).party = id;

  // ---- floor leaders
  const idx = new Map(seats.map((s, i) => [s, i]));
  const leaders = new Map<string, number>();
  // front-most seat, left-most on ties; the head party's leader takes the right-most front-row seat of the House
  for (const p of list) {
    if (p.id === "IND") continue;
    const own = seats.filter((s) => s.party === p.id);
    if (!own.length) continue;
    const front = Math.min(...own.map((s) => s.row));
    const row = own.filter((s) => s.row === front);
    const pick = p.id === head?.id && front === 0 ? row.sort((x, y) => x.th - y.th)[0] : row.sort((x, y) => y.th - x.th)[0];
    leaders.set(p.id, idx.get(pick) as number);
  }

  // The deputy (Deputy PM / Deputy CM): from another party it is that party's leader; from the head party it is the member
  // seated right next to the head's leader, on its left.
  let deputy: number | undefined;
  if (deputyId && deputyId !== head?.id) deputy = leaders.get(deputyId);
  else if (deputyId && head && deputyId === head.id) {
    const lead = leaders.get(head.id);
    const next = seats
      .map((seat, i) => ({ seat, i }))
      .filter(({ seat, i }) => seat.party === head.id && i !== lead)
      .sort((x, y) => x.seat.row - y.seat.row || x.seat.th - y.seat.th)[0];
    deputy = next?.i;
  }

  const out: HouseLayoutSeat[] = seats.map((s) => ({
    x: HOUSE_CX + s.r * Math.cos(s.th),
    y: HOUSE_CY - s.r * Math.sin(s.th),
    r: s.r,
    th: s.th,
    row: s.row,
    block: s.b,
    partyId: s.party as string,
  }));
  const letters = HOUSE_BLOCKS.map((letter, i) => {
    const a = Math.PI - i * (SPAN + GAP) - SPAN / 2;
    return { letter, x: HOUSE_CX + (r1 + dot + 16) * Math.cos(a), y: HOUSE_CY - (r1 + dot + 16) * Math.sin(a) + 4 };
  });
  return { seats: out, leaders, deputy, dot, r1, total, letters };
}
