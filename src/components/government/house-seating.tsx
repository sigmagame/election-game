"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import partiesData from "@/data/parties.json";
import { allianceShort, partyColor } from "@/lib/party-style";
import type { HouseSeating, HouseSide } from "@/engine/lok-sabha-negotiation-engine";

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
const SIDE_COLOR: Record<HouseSide, string> = { GOVERNMENT: "#d96a0b", OUTSIDE: "#f97316", OPPOSITION: "#0a7fc4", OTHERS: "#5b7fa6", NEUTRAL: "#8a7a00" };
/** Left to right as seen from the Speaker's chair. */
const SIDE_ORDER: HouseSide[] = ["OPPOSITION", "OTHERS", "NEUTRAL", "OUTSIDE", "GOVERNMENT"];

type Selection = { kind: "bloc"; id: string } | { kind: "party"; id: string } | null;

/** One seat per member on semicircular rows, ordered left to right by angle. */
function seatPositions(total: number) {
  const rows = total > 400 ? 9 : total > 150 ? 7 : total > 60 ? 5 : 3;
  const r0 = 120;
  const r1 = 350;
  const radii = Array.from({ length: rows }, (_, i) => r0 + ((r1 - r0) * i) / Math.max(1, rows - 1));
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.max(1, Math.round((total * r) / sum)));
  counts[counts.length - 1] += total - counts.reduce((a, b) => a + b, 0);
  const pts: Array<{ th: number; r: number }> = [];
  radii.forEach((r, row) => {
    const n = counts[row];
    for (let k = 0; k < n; k += 1) pts.push({ th: Math.PI * (1 - (n === 1 ? 0.5 : k / (n - 1))), r });
  });
  pts.sort((a, b) => b.th - a.th || a.r - b.r);
  const dot = Math.max(2.4, Math.min(4.4, 4.2 * Math.sqrt(543 / Math.max(total, 120))));
  return { pts: pts.slice(0, total), dot, r1 };
}

export function HouseSeatingView({ house }: { house: HouseSeating }) {
  const [sel, setSel] = useState<Selection>(null);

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
    const dots: Array<{ x: number; y: number; partyId: string; blocId: string; side: HouseSide; absent: boolean }> = [];
    const spans = new Map<HouseSide, { a0: number; a1: number }>();
    for (const bloc of ordered)
      for (const party of bloc.parties)
        for (let k = 0; k < party.seats; k += 1) {
          const p = pts[i];
          i += 1;
          if (!p) continue;
          dots.push({ x: CX + p.r * Math.cos(p.th), y: CY - p.r * Math.sin(p.th), partyId: party.partyId, blocId: bloc.id, side: bloc.side, absent: k >= party.seats - (party.absent ?? 0) });
          const span = spans.get(bloc.side);
          spans.set(bloc.side, { a0: span ? span.a0 : p.th, a1: p.th });
        }
    return { dots, dot, r1, spans, total };
  }, [house]);

  const match = (d: { partyId: string; blocId: string }) => !sel || (sel.kind === "party" ? d.partyId === sel.id : d.blocId === sel.id);
  const toggle = (next: Selection) => setSel((cur) => (cur && next && cur.kind === next.kind && cur.id === next.id ? null : next));
  const R = layout.r1 + 14;
  const legendBlocs = [...SIDE_ORDER].reverse().flatMap((side) => house.blocs.filter((b) => b.side === side));
  const selectedLine = (() => {
    if (!sel) return null;
    if (sel.kind === "party") {
      const bloc = house.blocs.find((b) => b.parties.some((p) => p.partyId === sel.id));
      const seats = bloc?.parties.find((p) => p.partyId === sel.id)?.seats ?? 0;
      return `${partyNames[sel.id] ?? sel.id} · ${seats} seats${bloc ? ` · ${allianceShort(bloc.name)} · ${ROLE[bloc.side]}` : ""}`;
    }
    const bloc = house.blocs.find((b) => b.id === sel.id);
    return bloc ? `${allianceShort(bloc.name)} · ${bloc.parties.reduce((n, p) => n + p.seats, 0)} seats · ${ROLE[bloc.side]}` : null;
  })();

  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground">
        <b className="text-foreground">{house.governmentSeats} for the government</b> · majority mark {house.majority} · {layout.total} seats
        {selectedLine ? <> · <span className="font-semibold text-foreground">{selectedLine}</span> (click again to clear)</> : null}
      </p>
      <div className="grid grid-cols-[60fr_40fr] gap-3">
        <div className="relative rounded-xl border border-border bg-background p-2">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="House seating" className="block h-auto w-full">
            <defs>
              <filter id="house-glow" x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation="2.4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            {[...layout.spans.entries()].map(([side, span]) => {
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
                  stroke={d.absent ? partyColor(d.partyId) : picked ? "#1c2038" : d.side === "OUTSIDE" ? "#f97316" : mine ? "var(--brand, #e8590c)" : "rgba(0,0,0,.25)"}
                  strokeWidth={d.absent ? 1 : picked ? 1.6 : d.side === "OUTSIDE" || mine ? 1.8 : 0.6}
                  filter={picked ? "url(#house-glow)" : undefined}
                  opacity={on ? 1 : 0.14}
                  onClick={() => toggle({ kind: "party", id: d.partyId })}
                  className="cursor-pointer"
                >
                  <title>{`${partyNames[d.partyId] ?? d.partyId} · ${ROLE[d.side]}${d.absent ? " · absent" : ""}`}</title>
                </circle>
              );
            })}
            <rect x={CX - 34} y={CY + 10} width={68} height={22} rx={6} fill="#6b4a00" />
            <text x={CX} y={CY + 25} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">SPEAKER</text>
          </svg>
          <span className="pointer-events-none absolute left-3 top-2 text-[10px] font-bold" style={{ color: SIDE_COLOR.OPPOSITION }}>MAIN OPPOSITION</span>
          {house.blocs.some((b) => b.side === "OTHERS") && <span className="pointer-events-none absolute left-[26%] top-1 text-[10px] font-bold" style={{ color: SIDE_COLOR.OTHERS }}>OPPOSITION</span>}
          {house.blocs.some((b) => b.side === "NEUTRAL") && <span className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 text-[10px] font-bold" style={{ color: SIDE_COLOR.NEUTRAL }}>NEUTRAL (ABSTAINED)</span>}
          <span className="pointer-events-none absolute right-3 top-2 text-right text-[10px] font-bold" style={{ color: SIDE_COLOR.GOVERNMENT }}>GOVERNMENT + OUTSIDE SUPPORT</span>
        </div>
        <div className="relative min-h-0">
          <div className="absolute inset-0 overflow-y-scroll pr-2 [scrollbar-gutter:stable] [scrollbar-width:thin]">
            {legendBlocs.map((bloc) => {
              const seats = bloc.parties.reduce((n, p) => n + p.seats, 0);
              const active = sel && (sel.kind === "bloc" ? sel.id === bloc.id : bloc.parties.some((p) => p.partyId === sel.id));
              return (
                <div key={bloc.id} className={`mb-2 rounded-lg border p-2 ${active ? "border-brand bg-brand/10" : "border-border bg-card"}`}>
                  <button type="button" onClick={() => toggle({ kind: "bloc", id: bloc.id })} className="flex w-full items-baseline justify-between gap-2 text-left">
                    <b className="text-sm">{allianceShort(bloc.name)}</b>
                    <b className="text-sm">{seats}</b>
                  </button>
                  <p className="text-[11px] text-muted-foreground">{ROLE[bloc.side]}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {[...bloc.parties].sort((a, b) => b.seats - a.seats).map((p) => {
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
export function HouseSeatingButton({ house, title = "The House" }: { house: HouseSeating | null | undefined; title?: string }) {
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
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Government and outside support sit to the right of the Speaker, the Main Opposition (the party or alliance with the most seats in opposition) to the left, then the rest of the Opposition, then the neutral parties that abstained, then the outside support next to the government. Hollow dots are members who were absent on the day of the vote. Dots take party colours. Click a party or alliance to highlight its seats.
            </DialogDescription>
          </DialogHeader>
          <HouseSeatingView house={house} />
        </DialogContent>
      </Dialog>
    </>
  );
}
