"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import partiesData from "@/data/parties.json";
import { allianceShort, partyColor } from "@/lib/party-style";
import type { HouseSeating, HouseSide } from "@/engine/lok-sabha/negotiation-engine";

const partyNames = Object.fromEntries((partiesData.parties as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));
const VIEW_W = 760;
const VIEW_H = 440;
const CX = VIEW_W / 2;
const CY = VIEW_H - 44;
const ROLE: Record<HouseSide, string> = {
  GOVERNMENT: "Government",
  OUTSIDE: "Outside support",
  OPPOSITION: "Main Opposition",
  OTHERS: "Opposition",
  NEUTRAL: "Neutral (abstained)",
};
/** Once the government is formed the House shows only Government, Outside support (if any), Opposition and Main Opposition. */
const FORMED_ROLE: Record<HouseSide, string> = { GOVERNMENT: "Government", OUTSIDE: "Outside support", OPPOSITION: "Main Opposition", OTHERS: "Opposition", NEUTRAL: "Opposition" };
const SIDE_COLOR: Record<HouseSide, string> = { GOVERNMENT: "#d96a0b", OUTSIDE: "#f97316", OPPOSITION: "#0a7fc4", OTHERS: "#5b7fa6", NEUTRAL: "#8a7a00" };
/** Left to right as seen from the Speaker's chair. */
const SIDE_ORDER: HouseSide[] = ["OPPOSITION", "OTHERS", "NEUTRAL", "OUTSIDE", "GOVERNMENT"];

const HEAD = "PM";
const BODY = "parliamentary";

type Selection = { kind: "bloc"; id: string } | { kind: "party"; id: string } | null;

/**
 * One seat per member on concentric semicircular rows, like a parliament chart: the rows are evenly spaced, every row
 * holds seats in proportion to its radius, and the seats are then ordered left to right by angle so that each party
 * fills a wedge of the House.
 */
function seatPositions(total: number) {
  const rows = Math.max(3, Math.min(14, Math.round(Math.sqrt(total / 3.3))));
  const r1 = 350;
  const r0 = r1 * 0.5;
  const step = (r1 - r0) / Math.max(1, rows - 1);
  const radii = Array.from({ length: rows }, (_, i) => r0 + step * i);
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.max(1, Math.round((total * r) / sum)));
  let diff = total - counts.reduce((a, b) => a + b, 0);
  for (let i = rows - 1; diff !== 0; i = (i - 1 + rows) % rows) {
    counts[i] += Math.sign(diff);
    diff -= Math.sign(diff);
  }
  const pts: Array<{ th: number; r: number }> = [];
  radii.forEach((r, row) => {
    const n = counts[row];
    for (let k = 0; k < n; k += 1) pts.push({ th: Math.PI * (1 - (n === 1 ? 0.5 : k / (n - 1))), r });
  });
  pts.sort((a, b) => b.th - a.th || a.r - b.r);
  const arc = Math.min(...radii.map((r, i) => (counts[i] > 1 ? (Math.PI * r) / (counts[i] - 1) : Infinity)));
  const dot = Math.max(2, Math.min(20, 0.4 * Math.min(step, arc)));
  return { pts: pts.slice(0, total), dot, r1 };
}

/** `fillAbsent`: show every member as a filled seat, even those absent from the floor test (the government is formed). */
export function HouseSeatingView({ house, fillAbsent = false }: { house: HouseSeating; fillAbsent?: boolean }) {
  const [sel, setSel] = useState<Selection>(null);
  const [leaderPick, setLeaderPick] = useState(false);
  const roleOf = (side: HouseSide) => (fillAbsent ? FORMED_ROLE[side] : ROLE[side]);

  const layout = useMemo(() => {
    const ordered = SIDE_ORDER.flatMap((side) =>
      house.blocs
        .filter((b) => b.side === side)
        .map((bloc) => ({
          ...bloc,
          parties: [...bloc.parties].sort((a, b) => (side === "GOVERNMENT" || side === "OUTSIDE" ? a.seats - b.seats : b.seats - a.seats)),
        })),
    );
    const total = ordered.reduce((n, b) => n + b.parties.reduce((m, p) => m + p.seats, 0), 0);
    const { pts, dot, r1 } = seatPositions(total);
    let i = 0;
    const dots: Array<{ x: number; y: number; r: number; th: number; partyId: string; blocId: string; side: HouseSide; absent: boolean }> = [];
    const spans = new Map<HouseSide, { a0: number; a1: number }>();
    for (const bloc of ordered)
      for (const party of bloc.parties)
        for (let k = 0; k < party.seats; k += 1) {
          const p = pts[i];
          i += 1;
          if (!p) continue;
          dots.push({ x: CX + p.r * Math.cos(p.th), y: CY - p.r * Math.sin(p.th), r: p.r, th: p.th, partyId: party.partyId, blocId: bloc.id, side: bloc.side, absent: !fillAbsent && k >= party.seats - (party.absent ?? 0) });
          const span = spans.get(bloc.side);
          spans.set(bloc.side, { a0: span ? span.a0 : p.th, a1: p.th });
        }
    // Each party's floor leader sits in the front row (the one nearest the Speaker). A party with no seat there swaps one
    // of its members with the nearest free front-row seat, so the leader still sits in front. With more parties than
    // front-row seats, the last ones take the frontmost seat they have.
    const leaderOf = new Map<string, number>();
    if (dots.length) {
      const front = Math.min(...dots.map((d) => d.r));
      const takenFront = new Set<number>();
      // The head of the government takes the right-most front-row seat and the Main Opposition Leader the left-most.
      const govBloc = house.blocs.find((b) => b.side === "GOVERNMENT");
      const headId = house.headPartyId && govBloc?.parties.some((p) => p.partyId === house.headPartyId) ? house.headPartyId : [...(govBloc?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
      const mainId = [...(house.blocs.find((b) => b.side === "OPPOSITION")?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
      const everyone = [...new Set(dots.map((d) => d.partyId))];
      const partyIds = [...[headId, mainId].filter((id): id is string => Boolean(id) && everyone.includes(id as string)), ...everyone.filter((id) => id !== headId && id !== mainId)];
      for (const partyId of partyIds) {
        const edge = partyId === headId ? "RIGHT" : partyId === mainId ? "LEFT" : null;
        const own = dots.map((d, idx) => idx).filter((idx) => dots[idx].partyId === partyId);
        if (edge) {
          const row = dots.map((d, idx) => idx).filter((idx) => dots[idx].r === front && !takenFront.has(idx));
          row.sort((a, b) => (edge === "RIGHT" ? dots[a].th - dots[b].th : dots[b].th - dots[a].th));
          const spot = row[0];
          if (spot !== undefined) {
            if (dots[spot].partyId !== partyId) {
              const from = own.reduce((best, idx) => (Math.abs(dots[idx].th - dots[spot].th) < Math.abs(dots[best].th - dots[spot].th) ? idx : best), own[0]);
              const other = { partyId: dots[spot].partyId, blocId: dots[spot].blocId, side: dots[spot].side, absent: dots[spot].absent };
              Object.assign(dots[spot], { partyId, blocId: dots[from].blocId, side: dots[from].side, absent: dots[from].absent });
              Object.assign(dots[from], other);
            }
            takenFront.add(spot);
            leaderOf.set(partyId, spot);
            continue;
          }
        }
        const ownFront = own.filter((idx) => dots[idx].r === front && !takenFront.has(idx));
        const pick = ownFront.find((idx) => !dots[idx].absent) ?? ownFront[0];
        if (pick !== undefined) {
          takenFront.add(pick);
          leaderOf.set(partyId, pick);
          continue;
        }
        const mean = own.reduce((n, idx) => n + dots[idx].th, 0) / own.length;
        const free = dots.map((d, idx) => idx).filter((idx) => dots[idx].r === front && !takenFront.has(idx));
        free.sort((a, b) => Math.abs(dots[a].th - mean) - Math.abs(dots[b].th - mean));
        const target = free[0];
        if (target === undefined) {
          leaderOf.set(partyId, own.reduce((best, idx) => (dots[idx].r < dots[best].r ? idx : best), own[0]));
          continue;
        }
        const from = own.reduce((best, idx) => (Math.abs(dots[idx].th - dots[target].th) < Math.abs(dots[best].th - dots[target].th) ? idx : best), own[0]);
        const swap = { partyId: dots[target].partyId, blocId: dots[target].blocId, side: dots[target].side, absent: dots[target].absent };
        Object.assign(dots[target], { partyId, blocId: dots[from].blocId, side: dots[from].side, absent: dots[from].absent });
        Object.assign(dots[from], swap);
        takenFront.add(target);
        leaderOf.set(partyId, target);
      }
    }
    // A floor leader is never shown absent: the absence moves to another member of the same party.
    for (const [partyId, idx] of leaderOf) {
      if (!dots[idx].absent) continue;
      const other = dots.findIndex((d, j) => d.partyId === partyId && !d.absent && j !== idx);
      if (other >= 0) dots[other].absent = true;
      dots[idx].absent = false;
    }
    return { dots, dot, r1, spans, total, leaderOf };
  }, [house]);

  // One bubble per party is its floor leader, seated in the front row. The leader of the governing party is the
  // PM; the largest party of the Main Opposition has the Main Opposition Leader; the rest of the Opposition has an Opposition Leader.
  const leaders = useMemo(() => {
    const label = new Map<string, string>();
    const dotOf = layout.leaderOf;
    const gov = house.blocs.find((b) => b.side === "GOVERNMENT");
    const head = house.headPartyId && gov?.parties.some((p) => p.partyId === house.headPartyId) ? house.headPartyId : [...(gov?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
    const main = house.blocs.find((b) => b.side === "OPPOSITION");
    const mainLeader = [...(main?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
    for (const bloc of house.blocs)
      for (const p of bloc.parties) {
        const role =
          bloc.side === "GOVERNMENT" ? (p.partyId === head ? `${HEAD}, Leader` : "Leader")
          : bloc.side === "OUTSIDE" || bloc.side === "NEUTRAL" ? "Leader"
          : bloc.side === "OPPOSITION" && p.partyId === mainLeader ? "Main Opposition Leader"
          : "Opposition Leader";
        label.set(p.partyId, `${role}, ${p.partyId} ${BODY} party`);
      }
    return { label, dotOf };
  }, [house, layout]);

  const match = (d: { partyId: string; blocId: string }) => !sel || (sel.kind === "party" ? d.partyId === sel.id : d.blocId === sel.id);
  const toggle = (next: Selection, leader = false) => { setLeaderPick(leader && Boolean(next)); setSel((cur) => (cur && next && cur.kind === next.kind && cur.id === next.id ? null : next)); };
  const R = layout.r1 + layout.dot + 9;
  const legendBlocs = [...SIDE_ORDER].reverse().flatMap((side) => house.blocs.filter((b) => b.side === side));
  // Outside support is shown party by party: only a party that really backed the government from outside carries the label.
  const legendCards = legendBlocs.flatMap((bloc) =>
    bloc.side === "OUTSIDE"
      ? bloc.parties.map((p) => ({ key: `${bloc.id}:${p.partyId}`, bloc, partyId: p.partyId, name: partyNames[p.partyId] ?? p.partyId, seats: p.seats, role: roleOf(bloc.side), parties: [p] }))
      : [{ key: bloc.id, bloc, partyId: null as string | null, name: allianceShort(bloc.name), seats: bloc.parties.reduce((n, p) => n + p.seats, 0), role: roleOf(bloc.side), parties: bloc.parties }],
  );
  const selectedLine = (() => {
    if (!sel) return null;
    if (sel.kind === "party") {
      const bloc = house.blocs.find((b) => b.parties.some((p) => p.partyId === sel.id));
      const seats = bloc?.parties.find((p) => p.partyId === sel.id)?.seats ?? 0;
      const leaderText = leaderPick ? leaders.label.get(sel.id) : null;
      return `${leaderText ? `${leaderText} · ` : ""}${partyNames[sel.id] ?? sel.id} · ${seats} seats${bloc ? ` · ${allianceShort(bloc.name)} · ${roleOf(bloc.side)}` : ""}`;
    }
    const bloc = house.blocs.find((b) => b.id === sel.id);
    return bloc ? `${allianceShort(bloc.name)} · ${bloc.parties.reduce((n, p) => n + p.seats, 0)} seats · ${roleOf(bloc.side)}` : null;
  })();

  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground">
        <b className="text-foreground">{house.governmentSeats} for the government</b> · majority mark {house.majority} · {layout.total} seats
        {selectedLine ? <> · <span className="font-semibold text-foreground">{selectedLine}</span> (click again to clear)</> : null}
      </p>
      <div className="grid grid-cols-[60fr_40fr] gap-3">
        <div className="relative rounded-xl border border-border bg-foreground/[0.04] p-2">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="House seating" className="block h-auto w-full">
            <defs>
              <filter id="house-glow" x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation="2.4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            {!fillAbsent && [...layout.spans.entries()].map(([side, span]) => {
              const x0 = CX + R * Math.cos(span.a0 - 0.004);
              const y0 = CY - R * Math.sin(span.a0 - 0.004);
              const x1 = CX + R * Math.cos(span.a1 + 0.004);
              const y1 = CY - R * Math.sin(span.a1 + 0.004);
              return <path key={side} d={`M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`} fill="none" stroke={SIDE_COLOR[side]} strokeWidth={3} strokeLinecap="round" />;
            })}
            {layout.dots.map((d, i) => {
              const on = match(d);
              const picked = Boolean(sel) && on;
              const mine = d.partyId === house.playerPartyId;
              return (
                <circle
                  key={i}
                  cx={d.x}
                  cy={d.y}
                  r={picked ? layout.dot * 1.3 : layout.dot}
                  fill={d.absent ? "none" : partyColor(d.partyId)}
                  stroke={d.absent ? partyColor(d.partyId) : picked ? "#1c2038" : d.side === "OUTSIDE" ? "#f97316" : mine ? "var(--brand, #e8590c)" : "rgba(0,0,0,.6)"}
                  strokeWidth={d.absent ? 1 : picked ? 1.6 : d.side === "OUTSIDE" || mine ? 1.8 : 0.6}
                  filter={picked ? "url(#house-glow)" : undefined}
                  opacity={on ? 1 : 0.14}
                  onClick={() => toggle({ kind: "party", id: d.partyId }, leaders.dotOf.get(d.partyId) === i)}
                  className="cursor-pointer"
                >
                  <title>{`${leaders.dotOf.get(d.partyId) === i ? `${leaders.label.get(d.partyId) ?? ""} · ` : ""}${partyNames[d.partyId] ?? d.partyId} · ${roleOf(d.side)}${d.absent ? " · absent" : ""}`}</title>
                </circle>
              );
            })}
            {[...leaders.dotOf.entries()].map(([partyId, i]) => {
              const d = layout.dots[i];
              if (!d) return null;
              return <circle key={`leader-${partyId}`} cx={d.x} cy={d.y} r={layout.dot * 1.7} fill="none" stroke="#f5b301" strokeWidth={1.8} opacity={match(d) ? 1 : 0.14} pointerEvents="none" />;
            })}
            <text x={CX} y={CY - 16} textAnchor="middle" fontSize={76} fontWeight={800} className="fill-foreground">{layout.total}</text>
            <rect x={CX - 34} y={CY + 10} width={68} height={22} rx={6} fill="#6b4a00" />
            <text x={CX} y={CY + 25} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">SPEAKER</text>
          </svg>
          <span className="pointer-events-none absolute left-3 top-2 text-[10px] font-bold" style={{ color: SIDE_COLOR.OPPOSITION }}>MAIN OPPOSITION</span>
          {!fillAbsent && house.blocs.some((b) => b.side === "OTHERS") && <span className="pointer-events-none absolute left-[26%] top-1 text-[10px] font-bold" style={{ color: SIDE_COLOR.OTHERS }}>OPPOSITION</span>}
          {!fillAbsent && house.blocs.some((b) => b.side === "NEUTRAL") && <span className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 text-[10px] font-bold" style={{ color: SIDE_COLOR.NEUTRAL }}>NEUTRAL (ABSTAINED)</span>}
          <span className="pointer-events-none absolute right-3 top-2 text-right text-[10px] font-bold" style={{ color: SIDE_COLOR.GOVERNMENT }}>{!fillAbsent && house.blocs.some((b) => b.side === "OUTSIDE") ? "GOVERNMENT + OUTSIDE SUPPORT" : "GOVERNMENT"}</span>
        </div>
        <div className="relative min-h-0">
          <div className="absolute inset-0 overflow-y-scroll pr-2 [scrollbar-gutter:stable] [scrollbar-width:thin]">
            {legendCards.map((card) => {
              const bloc = card.bloc;
              const active = sel && (card.partyId ? (sel.kind === "party" ? sel.id === card.partyId : sel.id === bloc.id) : sel.kind === "bloc" ? sel.id === bloc.id : bloc.parties.some((p) => p.partyId === sel.id));
              return (
                <div key={card.key} className={`mb-2 rounded-lg border p-2 ${active ? "border-brand bg-brand/10" : "border-border bg-card"}`}>
                  <button type="button" onClick={() => toggle(card.partyId ? { kind: "party", id: card.partyId } : { kind: "bloc", id: bloc.id })} className="flex w-full items-baseline justify-between gap-2 text-left">
                    <b className="text-sm">{card.name}</b>
                    <b className="text-sm">{card.seats}</b>
                  </button>
                  <p className="text-[11px] text-muted-foreground">{card.role}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {[...card.parties].sort((a, b) => b.seats - a.seats).map((p) => {
                      const picked = sel?.kind === "party" && sel.id === p.partyId;
                      return (
                        <button
                          key={p.partyId}
                          type="button"
                          onClick={() => toggle({ kind: "party", id: p.partyId })}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] ${picked ? "border-foreground bg-foreground text-background" : "border-border bg-background"}`}
                        >
                          <i className="size-2.5 rounded-full" style={{ background: partyColor(p.partyId) }} />
                          {partyNames[p.partyId] ?? p.partyId} {p.seats}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A button that opens the House seating in a pop-up. */
export function HouseSeatingButton({ house, title = "The House", fillAbsent = false, state }: { house: HouseSeating | null | undefined; title?: string; fillAbsent?: boolean; state?: string }) {
  const [open, setOpen] = useState(false);
  if (!house) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Show House seating
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{title}{state ? <span className="font-medium text-muted-foreground"> · {state}</span> : null}</DialogTitle>
            <DialogDescription className={fillAbsent ? "sr-only" : undefined}>
              {fillAbsent ? "How the government, its outside supporters and the opposition sit in the House." : "Government and outside support sit to the right of the Speaker, the Main Opposition (the party or alliance with the most seats in opposition) to the left, then the rest of the Opposition, then the neutral parties that abstained, then the outside support next to the government. Hollow dots are members who were absent on the day of the vote. Dots take party colours. Click a party or alliance to highlight its seats. The gold-ringed bubble in each party's front row is its floor leader: hover or click it to see the role."}
            </DialogDescription>
          </DialogHeader>
          <HouseSeatingView house={house} fillAbsent={fillAbsent} />
        </DialogContent>
      </Dialog>
    </>
  );
}
