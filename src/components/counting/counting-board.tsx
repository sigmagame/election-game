"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AllianceName } from "@/components/alliance-name";
import { ElectionMap } from "@/components/map/election-map";
import { PartyMark } from "@/components/party-mark";
import { Button } from "@/components/ui/button";
import {
  buildCounts,
  countedShare,
  leadChanges,
  longestRound,
  seatAt,
  unitOf,
  type CountingSeatInput,
  type CountUnit,
  type SeatCount,
  type SeatView,
  type UnitContext,
} from "@/engine/counting-engine";
import type { ExitUnit } from "@/lib/exit-poll";
import { allianceFull, blocColor, partyColor } from "@/lib/party-style";
import { allianceMemberUnion } from "@/lib/seat-projection";

type Speed = "slow" | "normal" | "fast";
const TICK_MS: Record<Speed, number> = { slow: 1800, normal: 1000, fast: 300 };
const SPEEDS: Array<[Speed, string]> = [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]];
type SeatFilter = "all" | "won" | "early" | "leading" | "close" | "changed";

const fmt = (n: number) => n.toLocaleString("en-IN");
/** A close seat is one where the lead is under 2% of every vote polled. */
const CLOSE_SHARE = 0.02;

export interface CountingBoardProps {
  kind: "lok-sabha" | "assembly";
  /** The state of an Assembly election (for its map). */
  state?: string;
  gameId: string;
  title: string;
  /** One short line under the title, e.g. "Assembly election". */
  subtitle: string;
  groupTitle: string;
  groupNoun: string;
  /** One entry per seat, already carrying the real voting result and its counting plan. */
  seats: CountingSeatInput[];
  ctx: UnitContext;
  majority: number;
  /** National exit poll units, to compare against the count as it goes. */
  exitUnits: ExitUnit[];
  resultsHref: string;
  votingHref: string;
  /** Where this game's counting progress is saved, so coming back shows the finished count instead of restarting. */
  saveKey: string;
}

/** Name of an alliance (N.D.A / I.N.D.I.A with full forms for the rivals) or a party contesting alone. */
function UnitLabel({ unit, block = false }: { unit: CountUnit | Pick<ExitUnit, "name" | "alliance"> & { isPlayer?: boolean }; block?: boolean }) {
  if (!unit.alliance || ("isPlayer" in unit && unit.isPlayer && !allianceFull(unit.name))) return <span>{unit.name}</span>;
  return <AllianceName name={unit.name} block={block} />;
}

/**
 * Colour of an alliance on the map and bars: the same rule as the results pages (BJP lends N.D.A its saffron,
 * INC lends I.N.D.I.A its colour). Only an alliance the player created takes the player's party colour.
 */
const memberCache = new WeakMap<UnitContext, Map<string, string[]>>();
const allMembers = (ctx: UnitContext) => {
  let m = memberCache.get(ctx);
  if (!m) memberCache.set(ctx, (m = allianceMemberUnion(ctx.groupsByState, ctx.playerAllianceName)));
  return m;
};
const colorOf = (unit: CountUnit, ctx: UnitContext) =>
  unit.alliance ? blocColor(unit.name, allMembers(ctx).get(unit.id) ?? unit.members, { isPlayer: unit.isPlayer, playerPartyId: ctx.playerPartyId, playerColor: ctx.playerAllianceColor, contested: ctx.contested }) : partyColor(unit.members[0] ?? unit.name);

export function CountingBoard(props: CountingBoardProps) {
  const { kind, state, gameId, seats, ctx, majority, exitUnits, resultsHref, votingHref, saveKey } = props;
  const counts = useMemo(() => buildCounts(gameId, seats), [gameId, seats]);
  const last = useMemo(() => longestRound(counts), [counts]);
  const [clock, setClock] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(saveKey) ?? "null") as { gameId: string; round: number } | null;
      return saved && saved.gameId === gameId ? Math.min(Math.max(0, saved.round), longestRound(buildCounts(gameId, seats))) : 0;
    } catch {
      return 0;
    }
  });
  const [speed, setSpeed] = useState<Speed>("normal");
  // Counting waits for the player to press Start. Coming back to a count already under way shows it paused.
  const [started, setStarted] = useState(clock >= 1);
  const [paused, setPaused] = useState(clock >= 1 && clock < last);
  const [tallyBy, setTallyBy] = useState<"alliance" | "party">("alliance");
  const [groupName, setGroupName] = useState<string | null>(null);
  const [seatId, setSeatId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SeatFilter>("all");
  const [query, setQuery] = useState("");
  // Round-by-round detail opens in place of the seat list (via the → button), not below it.
  const [detailOpen, setDetailOpen] = useState(false);
  const [tab, setTab] = useState<"seats" | "exit" | "groups">("seats");
  const finished = clock >= last;
  // When counting ends, Pause and Skip to end fade out first, then the results button takes their place.
  const [resultsShown, setResultsShown] = useState(clock >= last);
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => setResultsShown(true), 700);
    return () => window.clearTimeout(timer);
  }, [finished]);

  // Progress is saved every round, so leaving and coming back shows the count as it was (or finished).
  useEffect(() => {
    try {
      localStorage.setItem(saveKey, JSON.stringify({ gameId, round: clock }));
    } catch {
      /* storage unavailable */
    }
  }, [saveKey, gameId, clock]);

  // Counting runs on its own: one round per tick, every seat in the election at once.
  useEffect(() => {
    if (!started || paused || finished) return;
    const timer = window.setTimeout(() => setClock((c) => Math.min(last, c + 1)), TICK_MS[speed]);
    return () => window.clearTimeout(timer);
  }, [clock, started, paused, finished, speed, last]);

  const unitCache = useMemo(() => new Map<string, CountUnit>(), [ctx]);
  const unitFor = (state: string, party: string) => {
    const key = `${state}|${party}`;
    let u = unitCache.get(key);
    if (!u) {
      u = unitOf(ctx, state, party);
      unitCache.set(key, u);
    }
    return u;
  };

  const views = counts.map((c) => seatAt(c, clock));
  const indexById = useMemo(() => new Map(counts.map((c, i) => [c.id, i])), [counts]);
  const won = views.filter((v) => v?.won).length;
  const counted = countedShare(counts, clock);

  // Groups (states, or regions), biggest first.
  const groups = useMemo(() => {
    const byGroup = new Map<string, SeatCount[]>();
    for (const c of counts) byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);
    return [...byGroup].map(([name, list]) => ({ name, list })).sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
  }, [counts]);
  const activeGroup = groups.find((g) => g.name === groupName) ?? groups[0];

  // Columns: the biggest units by their final seats, always including the player's.
  const columns = useMemo(() => {
    const final = new Map<string, { unit: CountUnit; seats: number }>();
    for (const c of counts) {
      const u = unitFor(c.state, c.winnerPartyId);
      final.set(u.id, { unit: u, seats: (final.get(u.id)?.seats ?? 0) + 1 });
    }
    const all = [...final.values()].sort((a, b) => b.seats - a.seats);
    const top = all.slice(0, 4);
    const mine = all.find((x) => x.unit.isPlayer);
    if (mine && !top.includes(mine)) top[top.length - 1] = mine;
    return top.map((x) => x.unit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unitFor reads a cache keyed on ctx
  }, [counts, ctx]);

  // Running tally by alliance and by party.
  type Row = { id: string; unit: CountUnit | null; party: string; won: number; leading: number };
  const buildTally = (by: "alliance" | "party"): Row[] => {
    const rows = new Map<string, Row>();
    counts.forEach((c, i) => {
      const v = views[i];
      if (!v) return;
      const unit = unitFor(c.state, v.leaderId);
      const id = by === "alliance" ? unit.id : v.leaderId;
      const row = rows.get(id) ?? { id, unit: by === "alliance" ? unit : null, party: v.leaderId, won: 0, leading: 0 };
      if (v.won) row.won++;
      else row.leading++;
      rows.set(id, row);
    });
    return [...rows.values()].sort((a, b) => b.won + b.leading - (a.won + a.leading) || a.id.localeCompare(b.id));
  };
  /* eslint-disable react-hooks/exhaustive-deps -- views is rebuilt from clock every render */
  const allianceTally = useMemo(() => buildTally("alliance"), [counts, clock, ctx]);
  const partyTally = useMemo(() => buildTally("party"), [counts, clock, ctx]);
  // Each alliance's member parties with the seats they lead or have won, for the map legend and the side panel.
  const partiesOfUnit = useMemo(() => {
    const byUnit = new Map<string, Map<string, number>>();
    counts.forEach((c, i) => {
      const v = views[i];
      if (!v) return;
      const id = unitFor(c.state, v.leaderId).id;
      const parties = byUnit.get(id) ?? new Map<string, number>();
      parties.set(v.leaderId, (parties.get(v.leaderId) ?? 0) + 1);
      byUnit.set(id, parties);
    });
    return new Map([...byUnit].map(([id, m]) => [id, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))] as const));
  }, [counts, clock, ctx]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const tally = tallyBy === "alliance" ? allianceTally : partyTally;

  // Seats each alliance (or party contesting alone) has won and is still leading in right now, for the exit poll comparison.
  const seatsByUnit = new Map<string, { won: number; leading: number }>();
  counts.forEach((c, i) => {
    const v = views[i];
    if (!v) return;
    const id = unitFor(c.state, v.leaderId).id;
    const row = seatsByUnit.get(id) ?? { won: 0, leading: 0 };
    if (v.won) row.won++;
    else row.leading++;
    seatsByUnit.set(id, row);
  });

  const seatsOfGroup = activeGroup.list;
  const needle = query.trim().toLowerCase();
  const shownSeats = seatsOfGroup.filter((c) => {
    if (needle && !c.name.toLowerCase().includes(needle)) return false;
    const v = views[indexById.get(c.id) ?? 0];
    if (filter === "all") return true;
    if (!v) return false;
    if (filter === "won") return v.won;
    if (filter === "early") return v.won && c.early;
    if (filter === "leading") return !v.won;
    if (filter === "close") return v.leaderShare > 0 && v.lead < c.totalVotes * CLOSE_SHARE;
    return leadChanges(c, clock).length > 0;
  });
  const selected = seatsOfGroup.find((c) => c.id === seatId) ?? shownSeats[0] ?? seatsOfGroup[0];
  const selectedView = selected ? views[indexById.get(selected.id) ?? 0] : null;
  const chips: Array<[SeatFilter, string, number]> = [
    ["all", `All ${seatsOfGroup.length}`, seatsOfGroup.length],
    ["won", "Won", seatsOfGroup.filter((c) => views[indexById.get(c.id) ?? 0]?.won).length],
    ["early", "Won early", seatsOfGroup.filter((c) => views[indexById.get(c.id) ?? 0]?.won && c.early).length],
    ["leading", "Leading", seatsOfGroup.filter((c) => { const v = views[indexById.get(c.id) ?? 0]; return v && !v.won; }).length],
    ["close", "Close margins", 0],
    ["changed", "Lead changed", 0],
  ];

  const seatLine = (c: SeatCount, v: SeatView | null) => {
    if (!v) return "Counting has not begun";
    return `${c.name} · ${v.won ? (v.wonEarly ? "Won" : "Won, count finished") : "Leading"}: ${v.leaderId} by ${fmt(v.lead)} · round ${v.round} of ${c.rounds}`;
  };
  const mapFill = (id: string) => {
    const i = indexById.get(id);
    const v = i === undefined ? null : views[i];
    if (!v || i === undefined) return "var(--muted)";
    // In the Party view every seat takes the colour of the party leading or winning it; otherwise its alliance's colour.
    const hex = tallyBy === "party" ? partyColor(v.leaderId) : colorOf(unitFor(counts[i].state, v.leaderId), ctx);
    return v.won ? hex : `${hex}66`;
  };

  const totalSeats = counts.length || 1;
  const majorityAt = (majority / totalSeats) * 100;
  const closest = [...counts].filter((c) => c.finalMargin >= 0).sort((a, b) => a.finalMargin - b.finalMargin)[0];
  const biggest = [...counts].sort((a, b) => b.finalMargin - a.finalMargin)[0];

  return (
    <main className="mx-auto max-w-[1280px] space-y-3 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-xl font-semibold">{props.title}</h1>
          <p className="text-xs text-muted-foreground">{props.subtitle} · {counts.length} seats · {majority} for majority</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!started ? (
            <Button size="lg" className="tablet:min-h-11 bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => setStarted(true)}>Start counting</Button>
          ) : (
            <>
              {resultsShown ? null : (
                <Button disabled={finished} onClick={() => setPaused((p) => !p)} className="tablet:min-h-11 bg-brand text-brand-foreground transition-opacity duration-700 hover:bg-brand/90 disabled:opacity-0">{paused ? "Resume" : "Pause"}</Button>
              )}
              <div role="group" aria-label="Counting speed" className="inline-flex animate-in fade-in overflow-hidden rounded-lg border border-border text-sm duration-500">
                {SPEEDS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={speed === id} onClick={() => setSpeed(id)} className={`tablet:min-h-11 px-3 py-1.5 font-medium transition ${speed === id ? "bg-brand text-brand-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {resultsShown ? (
                <Button asChild className="tablet:min-h-11 animate-in fade-in bg-brand text-brand-foreground duration-500 hover:bg-brand/90"><Link href={resultsHref}>View election results →</Link></Button>
              ) : (
                <Button variant="outline" disabled={finished} onClick={() => setClock(last)} className="tablet:min-h-11 transition-opacity duration-700 disabled:opacity-0">Skip to end</Button>
              )}
            </>
          )}
        </div>
      </div>

      <section className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5" aria-label="Counting progress">
        <span className="whitespace-nowrap text-sm font-semibold">{clock < 1 ? "Not begun" : finished ? `All ${last} rounds done` : `Round ${clock} of ${last}`}</span>
        <div className="flex min-w-0 flex-1 gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={last} aria-valuenow={clock}>
          {last <= 40 ? Array.from({ length: last }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < clock ? "bg-brand" : "bg-muted"}`} />) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(clock / last) * 100}%` }} /></div>
          )}
        </div>
        <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{won} of {counts.length} seats called · about {Math.round(counted * 100)}% of votes counted</span>
      </section>

      <section className="grid gap-4 rounded-xl border border-border bg-card p-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 className="font-heading text-sm font-semibold">Map</h2>
            <ul className="flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-foreground/70" />Won</li>
              <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-foreground/60 bg-foreground/20" />Leading</li>
            </ul>
          </div>
          <div className="h-[480px] min-h-0 tablet:h-[320px]">
            <ElectionMap
              bare
              kind={kind}
              state={state}
              title="Counting map"
              fill={mapFill}
              label={(id) => { const i = indexById.get(id); return i === undefined ? id : seatLine(counts[i], views[i]); }}
              onSelect={(id) => { const i = indexById.get(id); if (i === undefined) return; setGroupName(counts[i].group); setSeatId(id); setFilter("all"); setTab("seats"); }}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-3 lg:border-l lg:border-border lg:pl-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-semibold">Running tally</h2>
            <div className="flex gap-0.5 rounded-lg bg-muted p-0.5 text-xs">
              {(["alliance", "party"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={tallyBy === k} onClick={() => setTallyBy(k)} className={`tablet:min-h-9 rounded-md px-3 py-1 font-semibold ${tallyBy === k ? "bg-brand text-brand-foreground" : "text-muted-foreground hover:text-foreground"}`}>{k === "alliance" ? "Alliance" : "Party"}</button>
              ))}
            </div>
          </div>
          {tally.length === 0 ? <p className="text-sm text-muted-foreground">Seats appear here once round 1 closes.</p> : (
            <ul tabIndex={0} aria-label="Tally list" className="scroll-rail min-h-0 max-h-[420px] space-y-3.5 overflow-y-auto py-1 pr-3 [scrollbar-gutter:stable] tablet:max-h-[280px]">
              {tally.slice(0, tallyBy === "party" ? 24 : 12).map((r) => {
                const total = r.won + r.leading;
                const color = r.unit ? colorOf(r.unit, ctx) : partyColor(r.party);
                const wonPct = Math.min(100, (r.won / totalSeats) * 100);
                const parties = r.unit ? (partiesOfUnit.get(r.id) ?? []) : [];
                return (
                  <li key={r.id} className="space-y-1">
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="size-2.5 shrink-0 self-center rounded-full" style={{ background: color }} />
                      <span className="min-w-0 flex-1 font-semibold">{r.unit ? <UnitLabel unit={r.unit} /> : <span className="inline-flex items-center gap-1.5"><PartyMark id={r.party} size={14} />{r.party}</span>}{r.unit?.isPlayer || (!r.unit && r.party === ctx.playerPartyId) ? <span className="ml-1.5 text-[11px] font-normal text-brand">You</span> : null}</span>
                      <b className="text-base tabular-nums">{total}</b>
                      <span className="w-24 text-right text-[11px] tabular-nums text-muted-foreground">{r.won} won · {r.leading} lead</span>
                    </div>
                    <div className="relative h-2 rounded-full bg-muted">
                      <div className="absolute inset-y-0 left-0 rounded-l-full" style={{ width: `${wonPct}%`, background: color }} />
                      <div className="absolute inset-y-0 rounded-r-full" style={{ left: `${wonPct}%`, width: `${Math.min(100 - wonPct, (r.leading / totalSeats) * 100)}%`, background: `${color}66` }} />
                      <div className="absolute -bottom-0.5 -top-0.5 w-0.5 bg-foreground/80" style={{ left: `${majorityAt}%` }} />
                    </div>
                    {tallyBy === "alliance" && parties.length > 1 ? (
                      <p className="text-[11px] text-muted-foreground">{parties.slice(0, 5).map(([party, n]) => `${party} ${n}`).join(" · ")}{parties.length > 5 ? ` · +${parties.length - 5} more` : ""}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-auto flex items-center gap-2 text-[11px] text-muted-foreground"><span className="h-3 w-0.5 bg-foreground/80" />Majority mark ({majority})</p>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <div role="tablist" aria-label="Count details" className="flex gap-0.5">
            {([["seats", "Seats"], ["exit", "Exit poll vs count"], ["groups", props.groupTitle]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setDetailOpen(false); }} className={`tablet:min-h-11 rounded-md px-3 py-1.5 text-sm ${tab === id ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
            ))}
          </div>
          {tab === "seats" && !detailOpen ? (
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="seat-group-select">Choose {props.groupNoun.toLowerCase()}</label>
              <select id="seat-group-select" value={activeGroup.name} onChange={(e) => { setGroupName(e.target.value); setSeatId(null); setFilter("all"); }} className="h-8 w-48 truncate rounded-md border border-border bg-muted px-2 text-xs font-medium tablet:h-11">
                {groups.map((g) => <option key={g.name} value={g.name}>{g.name} · {g.list.length}</option>)}
              </select>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search constituency" aria-label="Search a constituency" className="h-8 w-48 rounded-md border border-border bg-muted pl-8 pr-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 tablet:h-11" />
              </div>
            </div>
          ) : null}
        </div>
        {tab === "seats" && !detailOpen ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
            {chips.map(([id, label, n]) => (
              <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`tablet:min-h-11 rounded-full border px-3 py-1 text-xs ${filter === id ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-muted"}`}>
                {label}{id === "close" || id === "changed" || id === "all" ? "" : ` ${n}`}
              </button>
            ))}
          </div>
        ) : null}

        {finished ? (
          <p className="border-b border-success/30 bg-success/5 px-4 py-2 text-xs text-success">Counting is complete · all {counts.length} seats are won. Closest contest: {closest?.name} ({fmt(closest?.finalMargin ?? 0)} votes). Biggest margin: {biggest?.name} ({fmt(biggest?.finalMargin ?? 0)} votes).</p>
        ) : null}

        {tab === "seats" && selected ? (
          detailOpen ? (
            <div className="p-4">
              <button type="button" onClick={() => setDetailOpen(false)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted tablet:min-h-11">
                <span aria-hidden="true">←</span> Back to {activeGroup.name} seats
              </button>
              <RoundByRound count={selected} view={selectedView} clock={clock} />
            </div>
          ) : (
            <div tabIndex={0} role="region" aria-label="Seat list" className="scroll-rail max-h-[310px] overflow-auto [scrollbar-gutter:stable] tablet:max-h-[210px]">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="sticky top-0 z-[1] bg-background">
                  <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-1.5 font-medium">Constituency</th><th className="py-1.5 pr-2 font-medium">Round</th><th className="py-1.5 pr-2 font-medium">Status</th>
                    <th className="py-1.5 pr-2 font-medium">Leading / won</th><th className="py-1.5 pr-2 font-medium">Trailing</th><th className="py-1.5 pr-2 text-right font-medium">Lead now</th><th className="w-14 py-1.5 pr-3"><span className="sr-only">Round by round</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shownSeats.map((c) => {
                    const v = views[indexById.get(c.id) ?? 0];
                    const close = v ? v.lead < c.totalVotes * CLOSE_SHARE : false;
                    return (
                      <tr key={c.id} onClick={() => setSeatId(c.id)} className={`cursor-pointer border-b border-border/60 ${c.id === selected.id ? "bg-brand/5" : "hover:bg-muted/50"}`}>
                        <td className="px-4 py-2 font-medium">{c.name}</td>
                        <td className="py-2 pr-2 tabular-nums text-muted-foreground">{v ? `${v.round} / ${c.rounds}` : `0 / ${c.rounds}`}</td>
                        <td className="py-2 pr-2">
                          {!v ? <span className="text-xs text-muted-foreground">Waiting</span> : v.won ? (
                            <span className="inline-flex items-center gap-1.5 text-xs"><span className="size-2 rounded-full bg-success" /><span className="font-semibold">Won</span></span>
                          ) : <span className="inline-flex items-center gap-1.5 text-xs"><span className="size-2 rounded-full bg-brand" />Leading</span>}
                        </td>
                        <td className="py-2 pr-2">{v ? <span className={`${columns.find((u) => u.id === unitFor(c.state, v.leaderId).id)?.isPlayer ? "font-semibold text-brand" : ""}`}>{v.leaderId} · {fmt(v.leaderVotes)}</span> : "—"}</td>
                        <td className="py-2 pr-2 text-muted-foreground">{v && v.runnerId ? `${v.runnerId} · ${fmt(v.runnerVotes)}` : "—"}</td>
                        <td className={`py-2 pr-2 text-right tabular-nums ${close && v && !v.done ? "font-semibold text-brand" : ""}`}>{v ? `+${fmt(v.lead)}${v.done ? " final" : close ? " · close" : ""}` : "—"}</td>
                        <td className="py-1 pr-3 text-right">
                          <button type="button" aria-label={`Round by round for ${c.name}`} title="Round by round" onClick={(e) => { e.stopPropagation(); setSeatId(c.id); setDetailOpen(true); }} className="inline-grid size-8 place-items-center rounded-md border border-border text-sm font-semibold hover:bg-muted tablet:size-11">→</button>
                        </td>
                      </tr>
                    );
                  })}
                  {shownSeats.length === 0 ? <tr><td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">No seats match this filter yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {tab === "exit" ? (
          <ul className="scroll-rail max-h-[300px] space-y-2.5 overflow-y-auto p-4 text-sm [scrollbar-gutter:stable] tablet:max-h-[190px]">
            {exitUnits.slice(0, 8).map((u) => {
              const { won: wonNow, leading: leadingNow } = seatsByUnit.get(u.id) ?? { won: 0, leading: 0 };
              return (
                <li key={u.id} className="flex flex-wrap justify-between gap-2">
                  <UnitLabel unit={{ ...u, isPlayer: u.alliance && u.name === ctx.playerAllianceName.trim() }} />
                  <span className="text-muted-foreground">exit poll {u.lo} – {u.hi} · {clock >= 1 ? `won ${wonNow} · leading ${leadingNow}` : "count not begun"}</span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {tab === "groups" ? (
          <div className="scroll-rail max-h-[300px] overflow-auto [scrollbar-gutter:stable] tablet:max-h-[190px]">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-background">
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">{props.groupNoun}</th><th className="py-2 pr-2 font-medium">Seats</th><th className="py-2 pr-2 font-medium">Round</th>
                  {columns.map((u) => <th key={u.id} className="py-2 pr-2 font-medium"><UnitLabel unit={u} /></th>)}
                  <th className="py-2 pr-2 font-medium">Others</th><th className="py-2 pr-4 text-right font-medium">Declared</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const mine = g.list.map((c) => ({ c, v: views[indexById.get(c.id) ?? 0] }));
                  const longest = Math.max(...g.list.map((c) => c.rounds));
                  const perColumn = columns.map((u) => {
                    const inUnit = mine.filter(({ c, v }) => v && unitFor(c.state, v.leaderId).id === u.id);
                    return { won: inUnit.filter(({ v }) => v?.won).length, leading: inUnit.filter(({ v }) => v && !v.won).length };
                  });
                  const othersWon = mine.filter(({ v }) => v?.won).length - perColumn.reduce((a, x) => a + x.won, 0);
                  const othersLeading = mine.filter(({ v }) => v && !v.won).length - perColumn.reduce((a, x) => a + x.leading, 0);
                  const decl = mine.filter(({ v }) => v?.won).length;
                  return (
                    <tr key={g.name} onClick={() => { setGroupName(g.name); setSeatId(null); setFilter("all"); setTab("seats"); }} className={`cursor-pointer border-b border-border/60 ${g.name === activeGroup.name ? "bg-brand/5" : "hover:bg-muted/50"}`}>
                      <td className="px-4 py-2 font-semibold">{g.name}</td>
                      <td className="py-2 pr-2">{g.list.length}</td>
                      <td className="py-2 pr-2 tabular-nums">{clock >= longest ? `Done · ${longest}` : `${Math.min(clock, longest)} / ${longest}`}</td>
                      {perColumn.map((n, i) => <td key={columns[i].id} className={`py-2 pr-2 tabular-nums ${columns[i].isPlayer ? "text-brand" : ""}`}><b>{n.won}</b> <span className="text-xs text-muted-foreground">won</span> · {n.leading} <span className="text-xs text-muted-foreground">leading</span></td>)}
                      <td className="py-2 pr-2 tabular-nums"><b>{Math.max(0, othersWon)}</b> <span className="text-xs text-muted-foreground">won</span> · {Math.max(0, othersLeading)} <span className="text-xs text-muted-foreground">leading</span></td>
                      <td className="py-2 pr-4 text-right tabular-nums">{decl} won</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <p className="text-xs text-muted-foreground">Counting uses the votes already cast. <Link href={votingHref} className="underline underline-offset-4">Back to voting</Link></p>
    </main>
  );
}

/** Every counted round of one seat: who led, the share of all polled votes, and when it was won. */
function RoundByRound({ count, view, clock }: { count: SeatCount; view: SeatView | null; clock: number }) {
  if (!view) return null;
  const upTo = Math.min(clock, count.rounds);
  const changes = new Set(leadChanges(count, clock));
  const rows = Array.from({ length: upTo }, (_, i) => {
    const v = seatAt(count, i + 1)!;
    return { r: i + 1, v };
  });
  const half = Math.floor(count.totalVotes / 2) + 1;
  return (
    <div className="mt-5 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{count.name} · round by round</h3>
        <span className="text-xs text-muted-foreground">{fmt(count.totalVotes)} votes polled · {count.rounds} rounds · {count.stations} polling stations · more than half is {fmt(half)}</span>
      </div>
      <div className="mt-3 max-h-[360px] overflow-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="sticky top-0 bg-background"><tr className="border-b border-border text-xs text-muted-foreground"><th className="py-2 pr-2 font-medium">Round</th><th className="py-2 pr-2 font-medium">Leading</th><th className="py-2 pr-2 font-medium">Trailing</th><th className="py-2 pr-2 font-medium">Share of all polled</th><th className="py-2 text-right font-medium">Lead</th></tr></thead>
          <tbody>
            {rows.map(({ r, v }) => (
              <tr key={r} className={`border-b border-border/50 ${r === count.wonAt && v.won ? "bg-success/10" : ""} ${changes.has(r) ? "text-brand" : ""}`}>
                <td className="py-1.5 pr-2 tabular-nums">{r}</td>
                <td className="py-1.5 pr-2">{v.leaderId} · {fmt(v.leaderVotes)}{changes.has(r) ? " ↑" : ""}{r === count.wonAt ? <span className="ml-2 rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-white">WON</span> : null}</td>
                <td className="py-1.5 pr-2 text-muted-foreground">{v.runnerId ? `${v.runnerId} · ${fmt(v.runnerVotes)}` : "—"}</td>
                <td className="py-1.5 pr-2 tabular-nums">{(v.leaderShare * 100).toFixed(1)}%</td>
                <td className="py-1.5 text-right tabular-nums">+{fmt(v.lead)}{r === count.rounds ? " final" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {count.early
          ? `This seat flips from Leading to Won in round ${count.wonAt}, when the leader passes half of all polled votes. ${count.rounds - upTo > 0 ? `Rounds ${upTo + 1} to ${count.rounds} are still to count and only they decide the final margin.` : `Rounds ${count.wonAt + 1} to ${count.rounds} only added to the margin.`}`
          : "No party passes half of all polled votes before the end, so this seat is won when its last round closes."}
        {" "}An arrow marks a round where the lead changed hands.
      </p>
    </div>
  );
}
