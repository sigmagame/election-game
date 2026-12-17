"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import partiesData from "@/data/parties.json";
import { allianceShort, partyColor } from "@/lib/party-style";
import { HOUSE_CX, HOUSE_CY, layoutHouseBlocks } from "@/lib/house-block-layout";
import type { HouseSeating, HouseSide } from "@/engine/lok-sabha/negotiation-engine";

const partyNames = Object.fromEntries((partiesData.parties as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));
const VIEW_W = 760;
const VIEW_H = 440;
const CX = HOUSE_CX;
const CY = HOUSE_CY;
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
const DEPUTY = "Deputy PM";
const BODY = "parliamentary";

type Selection = { kind: "bloc"; id: string } | { kind: "party"; id: string } | null;

/** `fillAbsent`: show every member as a filled seat, even those absent from the floor test (the government is formed). */
export function HouseSeatingView({ house, fillAbsent = false }: { house: HouseSeating; fillAbsent?: boolean }) {
  const [sel, setSel] = useState<Selection>(null);
  const [pickText, setPickText] = useState<string | null>(null);
  const roleOf = (side: HouseSide) => (fillAbsent ? FORMED_ROLE[side] : ROLE[side]);

  const layout = useMemo(() => {
    const parties = house.blocs.flatMap((b) => b.parties.map((p) => ({ id: p.partyId, seats: p.seats, side: b.side })));
    const info = new Map<string, { blocId: string; side: HouseSide; seats: number; absent: number }>();
    for (const b of house.blocs) for (const p of b.parties) info.set(p.partyId, { blocId: b.id, side: b.side, seats: p.seats, absent: p.absent ?? 0 });
    const govBloc = house.blocs.find((b) => b.side === "GOVERNMENT");
    const headId = house.headPartyId && govBloc?.parties.some((p) => p.partyId === house.headPartyId) ? house.headPartyId : [...(govBloc?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
    const placed = layoutHouseBlocks(parties, headId, house.deputyPartyId);
    const seen = new Map<string, number>();
    const dots = placed.seats.map((s) => {
      const inf = info.get(s.partyId) as { blocId: string; side: HouseSide; seats: number; absent: number };
      const k = seen.get(s.partyId) ?? 0;
      seen.set(s.partyId, k + 1);
      return { x: s.x, y: s.y, r: s.r, th: s.th, partyId: s.partyId, blocId: inf.blocId, side: inf.side, absent: !fillAbsent && k >= inf.seats - inf.absent };
    });
    const leaderOf = placed.leaders;
    // A floor leader (and the deputy's bubble) is never shown absent: the absence moves to another member of the same party.
    const keep = new Set<number>([...leaderOf.values(), ...(placed.deputy !== undefined ? [placed.deputy] : [])]);
    for (const idx of keep) {
      if (!dots[idx].absent) continue;
      const other = dots.findIndex((d, j) => d.partyId === dots[idx].partyId && !d.absent && !keep.has(j));
      if (other >= 0) dots[other].absent = true;
      dots[idx].absent = false;
    }
    return { dots, deputy: placed.deputy, dot: placed.dot, r1: placed.r1, total: placed.total, leaderOf, letters: placed.letters };
  }, [house, fillAbsent]);

  // One bubble per party is its floor leader, seated in the front row. The leader of the governing party is the
  // PM; the largest party of the Main Opposition has the Main Opposition Leader; the rest of the Opposition has an Opposition Leader.
  const leaders = useMemo(() => {
    const label = new Map<string, string>();
    const dotOf = layout.leaderOf;
    const deputyId = house.deputyPartyId;
    const gov = house.blocs.find((b) => b.side === "GOVERNMENT");
    const head = house.headPartyId && gov?.parties.some((p) => p.partyId === house.headPartyId) ? house.headPartyId : [...(gov?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
    const main = house.blocs.find((b) => b.side === "OPPOSITION");
    const mainLeader = [...(main?.parties ?? [])].sort((a, b) => b.seats - a.seats)[0]?.partyId;
    for (const bloc of house.blocs)
      for (const p of bloc.parties) {
        const role =
          bloc.side === "GOVERNMENT" ? (p.partyId === head ? `${HEAD}, Leader` : p.partyId === deputyId ? `${DEPUTY}, Leader` : "Leader")
          : bloc.side === "OUTSIDE" || bloc.side === "NEUTRAL" ? "Leader"
          : bloc.side === "OPPOSITION" && p.partyId === mainLeader ? "Main Opposition Leader"
          : "Opposition Leader";
        label.set(p.partyId, `${role}, ${p.partyId} ${BODY} party`);
      }
    // The deputy from the head's own party is a second bubble right next to the head's leader.
    const deputyOwn = deputyId && deputyId === head ? `${DEPUTY}, ${deputyId} ${BODY} party` : null;
    return { label, dotOf, deputyOwn };
  }, [house, layout]);
  // What a bubble stands for, if it is a floor leader or the deputy.
  const markOf = (partyId: string, i: number): string | null => (layout.deputy === i && leaders.deputyOwn ? leaders.deputyOwn : leaders.dotOf.get(partyId) === i ? (leaders.label.get(partyId) ?? null) : null);

  const match = (d: { partyId: string; blocId: string }) => !sel || (sel.kind === "party" ? d.partyId === sel.id : d.blocId === sel.id);
  const toggle = (next: Selection, text: string | null = null) => { setPickText(next ? text : null); setSel((cur) => (cur && next && cur.kind === next.kind && cur.id === next.id ? null : next)); };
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
      const leaderText = pickText;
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
            {layout.letters.map((l) => (
              <text key={l.letter} x={l.x} y={l.y} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-muted-foreground">{l.letter}</text>
            ))}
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
                  onClick={() => toggle({ kind: "party", id: d.partyId }, markOf(d.partyId, i))}
                  className="cursor-pointer"
                >
                  <title>{`${markOf(d.partyId, i) ? `${markOf(d.partyId, i)} · ` : ""}${partyNames[d.partyId] ?? d.partyId} · ${roleOf(d.side)}${d.absent ? " · absent" : ""}`}</title>
                </circle>
              );
            })}
            {[...leaders.dotOf.entries()].map(([partyId, i]) => {
              const d = layout.dots[i];
              if (!d) return null;
              const isDeputy = Boolean(house.deputyPartyId) && partyId === house.deputyPartyId && !leaders.deputyOwn && layout.deputy === i;
              return (
                <g key={`leader-${partyId}`} opacity={match(d) ? 1 : 0.14} pointerEvents="none">
                  <circle cx={d.x} cy={d.y} r={layout.dot * 1.7} fill="none" stroke="#f5b301" strokeWidth={1.8} />
                  {isDeputy && <circle cx={d.x} cy={d.y} r={layout.dot * 2.35} fill="none" stroke="#22d3ee" strokeWidth={1.8} />}
                </g>
              );
            })}
            {layout.deputy !== undefined && leaders.deputyOwn && layout.dots[layout.deputy] && (
              <circle cx={layout.dots[layout.deputy].x} cy={layout.dots[layout.deputy].y} r={layout.dot * 1.7} fill="none" stroke="#22d3ee" strokeWidth={1.8} opacity={match(layout.dots[layout.deputy]) ? 1 : 0.14} pointerEvents="none" />
            )}
            <text x={CX} y={CY - 16} textAnchor="middle" fontSize={76} fontWeight={800} className="fill-foreground">{layout.total}</text>
            <rect x={CX - 34} y={CY + 10} width={68} height={22} rx={6} fill="#6b4a00" />
            <text x={CX} y={CY + 25} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">SPEAKER</text>
          </svg>
          <span className="pointer-events-none absolute left-3 top-2 text-[10px] font-bold" style={{ color: SIDE_COLOR.OPPOSITION }}>MAIN OPPOSITION</span>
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
              {fillAbsent ? "How the government, its outside supporters and the opposition sit in the House." : "The House is seated in six blocks, A to F, as in the real chamber: the government and its allies on the right of the Speaker (blocks A to C, the head party filling from A), the Main Opposition on the left (filling from F), with the rest of the Opposition beside it. Hollow dots are members who were absent on the day of the vote. Dots take party colours. Click a party or alliance to highlight its seats. The gold-ringed bubble in each party's front row is its floor leader: hover or click it to see the role. A blue ring marks the Deputy PM or Deputy CM."}
            </DialogDescription>
          </DialogHeader>
          <HouseSeatingView house={house} fillAbsent={fillAbsent} />
        </DialogContent>
      </Dialog>
    </>
  );
}
